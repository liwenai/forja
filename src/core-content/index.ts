import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ForjaManifest, RolePermissions } from "../core/manifest.js";

/** Raíz de las plantillas del núcleo empaquetadas con Forja. */
export const CORE_TEMPLATE_DIR = fileURLToPath(
  new URL("../../templates/core/", import.meta.url),
);

/** Rutas relativas (con `/`) de todas las plantillas del núcleo, ordenadas. */
export async function listCoreTemplates(
  dir: string = CORE_TEMPLATE_DIR,
): Promise<string[]> {
  const out: string[] = [];
  async function walk(abs: string, rel: string): Promise<void> {
    for (const entry of (await readdir(abs, { withFileTypes: true })).sort(
      (a, b) => (a.name < b.name ? -1 : 1),
    )) {
      const r = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) await walk(path.join(abs, entry.name), r);
      else if (entry.isFile()) out.push(r);
    }
  }
  await walk(dir, "");
  return out;
}

export function readCoreTemplate(
  rel: string,
  dir: string = CORE_TEMPLATE_DIR,
): Promise<string> {
  return readFile(path.join(dir, ...rel.split("/")), "utf8");
}

export type Capability = "read" | "write" | "shell";

export interface NeutralFrontmatter {
  [key: string]: string | string[];
}

export interface NeutralDocument {
  frontmatter: NeutralFrontmatter;
  body: string;
}

/**
 * Frontmatter neutral de agentes y comandos del núcleo: `clave: valor`, listas `[a, b]`
 * y cadenas entre comillas dobles (JSON). Solo para plantillas propias de Forja.
 */
export function parseNeutral(text: string): NeutralDocument {
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(text.replace(/\r\n?/g, "\n"));
  if (!m) throw new Error("falta el frontmatter (---)");
  const frontmatter: NeutralFrontmatter = {};
  for (const line of (m[1] ?? "").split("\n")) {
    if (!line.trim()) continue;
    const kv = /^([a-z][a-z-]*):\s*(.*)$/.exec(line);
    if (!kv) throw new Error(`línea de frontmatter inválida: ${line}`);
    const key = kv[1] as string;
    const raw = (kv[2] ?? "").trim();
    if (raw.startsWith("[")) {
      if (!raw.endsWith("]")) throw new Error(`lista sin cerrar en ${key}`);
      frontmatter[key] = raw
        .slice(1, -1)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (raw.startsWith('"')) {
      frontmatter[key] = JSON.parse(raw) as string;
    } else {
      frontmatter[key] = raw;
    }
  }
  return { frontmatter, body: text.replace(/\r\n?/g, "\n").slice(m[0].length) };
}

/** Comandos de solo lectura de git que el auditor necesita. */
const AUDITOR_GIT = [
  "git status *",
  "git diff *",
  "git log *",
  "git show *",
  "git rev-parse *",
];

/**
 * Permisos máximos de los subagentes del núcleo (SPEC §6.1). El orquestador no figura:
 * es la sesión principal, sujeta a los permisos del runtime y a la aprobación humana.
 */
export function coreRoleDefaults(
  commands: ForjaManifest["commands"],
): Record<string, RolePermissions> {
  const runs = [commands.test, commands.build, commands.audit].filter(
    (c): c is string => Boolean(c),
  );
  return {
    "requirement-analyst": { write: ["docs/specs/*/SPEC.md"], bash: [] },
    architect: { write: ["docs/specs/*/PLAN.md"], bash: [] },
    "qa-reviewer": { write: [], bash: [] },
    "security-auditor": { write: [], bash: [...runs, ...AUDITOR_GIT] },
  };
}

export const CORE_ROLE_DESCRIPTIONS: Record<
  string,
  { description: string; limits: string }
> = {
  "requirement-analyst": {
    description:
      "Convierte el requerimiento en spec formal con criterios verificables.",
    limits: "Solo escribe `docs/specs/*/SPEC.md`; sin código ni shell.",
  },
  architect: {
    description: "Analiza impacto y escribe el plan técnico.",
    limits: "Solo escribe `docs/specs/*/PLAN.md`; sin código ni shell.",
  },
  "qa-reviewer": {
    description:
      "Revisa el diff estable contra criterios y checklist del dominio.",
    limits: "Solo lectura; sin shell.",
  },
  "security-auditor": {
    description: "Audita commits y emite el veredicto de las puertas 4 y 6.",
    limits:
      "Solo lectura; shell limitado a tests, build, auditoría y git de lectura.",
  },
};
