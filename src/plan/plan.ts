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
  /** Final content (empty for `respect`). */
  content: string;
  /** Current content, null if missing. */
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
 * Computes what is created, merged or kept (SPEC §7.2 ③, RF-05). Read-only.
 * `state`: Forja state files written as is (e.g. `.forja/diagnosis.json`).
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
            message: `block ${c.id}: ${c.message}`,
          });
        const note =
          existing !== null &&
          r.action === "merge" &&
          !/<!--\s*forja:/.test(existing)
            ? "previous content kept in block forja:user id=legacy"
            : undefined;
        entries.push(entry(r.action, r.content, note));
      } catch (e) {
        if (!(e instanceof MarkerError)) throw e;
        conflicts.push({ path: g.path, message: e.message });
        entries.push(entry("respect", "", "invalid markers: left untouched"));
      }
    } else if (g.ownership === "owned") {
      if (existing === null) entries.push(entry("create", g.content));
      else if (existing === g.content) entries.push(entry("respect", ""));
      else if (base !== null && existing === base)
        entries.push(entry("merge", g.content, "core update"));
      else {
        const why =
          base === null
            ? "a file of your own already exists at this path"
            : "core file edited by hand";
        conflicts.push({
          path: g.path,
          message: `${why}; yours is kept`,
        });
        entries.push(entry("respect", "", why));
      }
    } else if (g.ownership === "seed") {
      entries.push(
        existing === null
          ? entry("create", g.content)
          : entry("respect", "", "project content"),
      );
    } else if (g.ownership === "mcp") {
      let current: Parameters<typeof mergeMcpConfig>[0] = null;
      if (existing !== null) {
        try {
          current = JSON.parse(existing) as typeof current;
        } catch {
          conflicts.push({
            path: g.path,
            message: "invalid JSON; fix it and run again",
          });
          entries.push(entry("respect", "", "invalid JSON"));
          continue;
        }
      }
      const merged = `${JSON.stringify(mergeMcpConfig(current, JSON.parse(g.content)), null, 2)}\n`;
      if (existing === null) entries.push(entry("create", merged));
      else if (merged === existing) entries.push(entry("respect", ""));
      else
        entries.push(
          entry("merge", merged, "MCP servers added; yours are kept"),
        );
    } else {
      let current: ClaudeSettings | null = null;
      if (existing !== null) {
        try {
          current = JSON.parse(existing) as ClaudeSettings;
        } catch {
          conflicts.push({
            path: g.path,
            message: "invalid JSON; fix it and run again",
          });
          entries.push(entry("respect", "", "invalid JSON"));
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
          entry("merge", merged, "Forja rules and hook added; yours are kept"),
        );
    }
  }

  // Base copy of what Forja manages: the reference for the three-way merge (SPEC §6.4).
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

/** Unified diff of what would change (without the base copy, which is internal). */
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
  create: "create",
  merge: "merge",
  respect: "keep",
};

/** `forja-plan.md`: readable plan summary for approval (SPEC §7.2 ③). */
export function planMarkdown(plan: AdoptionPlan, title: string): string {
  const s = planSummary(plan);
  const lines = [
    `# Forja plan — ${title}`,
    "",
    `Summary: ${s.create} create · ${s.merge} merge · ${s.respect} keep`,
    "",
    `Plan hash: \`${plan.hash}\``,
    "",
    "| File | Action | Type | Note |",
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
      `Plus ${internal.length} internal file(s) in \`.forja/\` (base copy and diagnosis).`,
    );
  lines.push("", "## Conflicts", "");
  if (plan.conflicts.length)
    for (const c of plan.conflicts) lines.push(`- \`${c.path}\`: ${c.message}`);
  else lines.push("None.");
  lines.push(
    "",
    "Nothing is written until you approve this plan. Forja never commits.",
    "",
  );
  return lines.join("\n");
}
