import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ForjaManifest, RolePermissions } from "../core/manifest.js";

/** Root of the core templates shipped with Forja. */
export const CORE_TEMPLATE_DIR = fileURLToPath(
  new URL("../../templates/core/", import.meta.url),
);

/** Relative paths (with `/`) of every core template, sorted. */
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
 * Neutral frontmatter of core agents and commands: `key: value`, lists `[a, b]`
 * and double-quoted strings (JSON). Only for Forja's own templates.
 */
export function parseNeutral(text: string): NeutralDocument {
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(text.replace(/\r\n?/g, "\n"));
  if (!m) throw new Error("missing frontmatter (---)");
  const frontmatter: NeutralFrontmatter = {};
  for (const line of (m[1] ?? "").split("\n")) {
    if (!line.trim()) continue;
    const kv = /^([a-z][a-z-]*):\s*(.*)$/.exec(line);
    if (!kv) throw new Error(`invalid frontmatter line: ${line}`);
    const key = kv[1] as string;
    const raw = (kv[2] ?? "").trim();
    if (raw.startsWith("[")) {
      if (!raw.endsWith("]")) throw new Error(`unclosed list in ${key}`);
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

/** Read-only git commands the auditor needs. */
const AUDITOR_GIT = [
  "git status *",
  "git diff *",
  "git log *",
  "git show *",
  "git rev-parse *",
];

/**
 * Maximum permissions of the core subagents (SPEC §6.1). The orchestrator is not listed:
 * it is the main session, bound by the runtime permissions and human approval.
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
      "Turns the request into a formal spec with verifiable criteria.",
    limits: "Writes only `docs/specs/*/SPEC.md`; no code or shell.",
  },
  architect: {
    description: "Analyzes impact and writes the technical plan.",
    limits: "Writes only `docs/specs/*/PLAN.md`; no code or shell.",
  },
  "qa-reviewer": {
    description:
      "Reviews the stable diff against the criteria and the domain checklist.",
    limits: "Read-only; no shell.",
  },
  "security-auditor": {
    description: "Audits commits and issues the verdict for gates 4 and 6.",
    limits:
      "Read-only; shell limited to tests, build, audit and read-only git.",
  },
};
