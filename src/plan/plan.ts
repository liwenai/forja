import { readFile } from "node:fs/promises";
import { createTwoFilesPatch } from "diff";
import {
  type ClaudeSettings,
  mergeClaudeSettings,
  stringifySettings,
} from "../adapters/claude-settings.js";
import { mergeMcpConfig } from "../adapters/claude-tools.js";
import type { GeneratedFile, Ownership } from "../adapters/types.js";
import { resolveInside } from "../core/paths.js";
import { type Plan, type PlanAction, planHash } from "../core/writer.js";
import { MarkerError, mergeDocument } from "../merge/blocks.js";

export const BASE_DIR = ".forja/base";

export interface PlanEntry {
  path: string;
  action: PlanAction;
  ownership: Ownership | "base" | "state";
  /** Contenido final (vacío en `respect`). */
  content: string;
  /** Contenido actual, null si no existe. */
  existing: string | null;
  note?: string;
}

export interface PlanConflict {
  path: string;
  message: string;
}

export interface AdoptionPlan {
  entries: PlanEntry[];
  conflicts: PlanConflict[];
  hash: string;
}

async function readOrNull(root: string, rel: string): Promise<string | null> {
  try {
    return await readFile(resolveInside(root, rel), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

const basePath = (rel: string): string => `${BASE_DIR}/${rel}`;

/**
 * Calcula qué se crea, fusiona o respeta (SPEC §7.2 ③, RF-05). Solo lee.
 * `state`: archivos de estado de Forja que se escriben tal cual (p. ej. `.forja/diagnostico.json`).
 */
export async function buildPlan(
  root: string,
  generated: GeneratedFile[],
  state: Array<{ path: string; content: string }> = [],
): Promise<AdoptionPlan> {
  const entries: PlanEntry[] = [];
  const conflicts: PlanConflict[] = [];

  for (const g of generated) {
    const existing = await readOrNull(root, g.path);
    const base =
      g.ownership === "markers" || g.ownership === "owned"
        ? await readOrNull(root, basePath(g.path))
        : null;
    const entry = (
      action: PlanAction,
      content: string,
      note?: string,
    ): PlanEntry => ({
      path: g.path,
      action,
      ownership: g.ownership,
      content: action === "respect" ? "" : content,
      existing,
      ...(note ? { note } : {}),
    });

    if (g.ownership === "markers") {
      try {
        const r = mergeDocument(g.path, existing, g.content, base);
        for (const c of r.conflicts)
          conflicts.push({
            path: g.path,
            message: `bloque ${c.id}: ${c.message}`,
          });
        const note =
          existing !== null &&
          r.action === "merge" &&
          !/<!--\s*forja:/.test(existing)
            ? "contenido previo conservado en bloque forja:user id=legado"
            : undefined;
        entries.push(entry(r.action, r.content, note));
      } catch (e) {
        if (!(e instanceof MarkerError)) throw e;
        conflicts.push({ path: g.path, message: e.message });
        entries.push(entry("respect", "", "marcadores inválidos: no se toca"));
      }
    } else if (g.ownership === "owned") {
      if (existing === null) entries.push(entry("create", g.content));
      else if (existing === g.content) entries.push(entry("respect", ""));
      else if (base !== null && existing === base)
        entries.push(entry("merge", g.content, "actualización del núcleo"));
      else {
        const why =
          base === null
            ? "ya existe un archivo propio en esta ruta"
            : "archivo del núcleo editado a mano";
        conflicts.push({
          path: g.path,
          message: `${why}; se conserva el tuyo`,
        });
        entries.push(entry("respect", "", why));
      }
    } else if (g.ownership === "seed") {
      entries.push(
        existing === null
          ? entry("create", g.content)
          : entry("respect", "", "contenido del proyecto"),
      );
    } else if (g.ownership === "mcp") {
      let current: Parameters<typeof mergeMcpConfig>[0] = null;
      if (existing !== null) {
        try {
          current = JSON.parse(existing) as typeof current;
        } catch {
          conflicts.push({
            path: g.path,
            message: "JSON inválido; corrígelo y repite",
          });
          entries.push(entry("respect", "", "JSON inválido"));
          continue;
        }
      }
      const merged = `${JSON.stringify(mergeMcpConfig(current, JSON.parse(g.content)), null, 2)}\n`;
      if (existing === null) entries.push(entry("create", merged));
      else if (merged === existing) entries.push(entry("respect", ""));
      else
        entries.push(
          entry(
            "merge",
            merged,
            "se añaden servidores MCP; los tuyos se conservan",
          ),
        );
    } else {
      let current: ClaudeSettings | null = null;
      if (existing !== null) {
        try {
          current = JSON.parse(existing) as ClaudeSettings;
        } catch {
          conflicts.push({
            path: g.path,
            message: "JSON inválido; corrígelo y repite",
          });
          entries.push(entry("respect", "", "JSON inválido"));
          continue;
        }
      }
      const merged = stringifySettings(
        mergeClaudeSettings(current, JSON.parse(g.content) as ClaudeSettings),
      );
      if (existing === null) entries.push(entry("create", merged));
      else if (merged === existing) entries.push(entry("respect", ""));
      else
        entries.push(
          entry(
            "merge",
            merged,
            "se añaden reglas y el hook de Forja; lo tuyo se conserva",
          ),
        );
    }
  }

  // Copia base de lo que Forja gestiona: es la referencia del merge de tres vías (SPEC §6.4).
  for (const g of generated) {
    if (g.ownership !== "markers" && g.ownership !== "owned") continue;
    const rel = basePath(g.path);
    const existing = await readOrNull(root, rel);
    if (existing === g.content) continue;
    entries.push({
      path: rel,
      action: existing === null ? "create" : "merge",
      ownership: "base",
      content: g.content,
      existing,
    });
  }
  for (const s of state) {
    const existing = await readOrNull(root, s.path);
    if (existing === s.content) continue;
    entries.push({
      path: s.path,
      action: existing === null ? "create" : "merge",
      ownership: "state",
      content: s.content,
      existing,
    });
  }

  entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { entries, conflicts, hash: planHash(toWriterPlan(entries)) };
}

export function toWriterPlan(entries: PlanEntry[]): Plan {
  return {
    files: entries.map((e) => ({
      path: e.path,
      action: e.action,
      content: e.content,
    })),
  };
}

export function planSummary(plan: AdoptionPlan): Record<PlanAction, number> {
  const count = { create: 0, merge: 0, respect: 0 };
  for (const e of plan.entries)
    if (e.ownership !== "base" && e.ownership !== "state") count[e.action]++;
  return count;
}

/** Diff unificado de lo que cambiaría (sin la copia base, que es interna). */
export function planDiff(plan: AdoptionPlan): string {
  return plan.entries
    .filter((e) => e.action !== "respect" && e.ownership !== "base")
    .map((e) =>
      createTwoFilesPatch(
        e.existing === null ? "/dev/null" : `a/${e.path}`,
        `b/${e.path}`,
        e.existing ?? "",
        e.content,
        "",
        "",
        { context: 3 },
      ),
    )
    .join("");
}

const ACTION_LABEL: Record<PlanAction, string> = {
  create: "crear",
  merge: "fusionar",
  respect: "respetar",
};

/** `forja-plan.md`: resumen legible del plan para aprobarlo (SPEC §7.2 ③). */
export function planMarkdown(plan: AdoptionPlan, title: string): string {
  const s = planSummary(plan);
  const lines = [
    `# Plan de Forja — ${title}`,
    "",
    `Resumen: ${s.create} crear · ${s.merge} fusionar · ${s.respect} respetar`,
    "",
    `Hash del plan: \`${plan.hash}\``,
    "",
    "| Archivo | Acción | Tipo | Nota |",
    "|---|---|---|---|",
  ];
  for (const e of plan.entries) {
    if (e.ownership === "base" || e.ownership === "state") continue;
    lines.push(
      `| \`${e.path}\` | ${ACTION_LABEL[e.action]} | ${e.ownership} | ${e.note ?? ""} |`,
    );
  }
  const internal = plan.entries.filter(
    (e) => e.ownership === "base" || e.ownership === "state",
  );
  if (internal.length)
    lines.push(
      "",
      `Además, ${internal.length} archivo(s) internos en \`.forja/\` (copia base y diagnóstico).`,
    );
  lines.push("", "## Conflictos", "");
  if (plan.conflicts.length)
    for (const c of plan.conflicts) lines.push(`- \`${c.path}\`: ${c.message}`);
  else lines.push("Ninguno.");
  lines.push(
    "",
    "Nada se escribe hasta que apruebes este plan. Forja nunca hace commit.",
    "",
  );
  return lines.join("\n");
}
