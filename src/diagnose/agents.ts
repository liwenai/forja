import { basename } from "./files.js";

export type AgentConfigKind =
  | "agents-md"
  | "claude-md"
  | "dot-claude"
  | "opencode"
  | "opencode-json"
  | "cursor";

export interface AgentConfigEntry {
  kind: AgentConfigKind;
  path: string;
}

/** Configuración de agentes existente: instrucciones (en cualquier nivel) y carpetas de runtime. */
export function detectAgentConfig(files: string[]): AgentConfigEntry[] {
  const found = new Map<string, AgentConfigEntry>();
  const add = (kind: AgentConfigKind, path: string) =>
    found.set(`${kind}:${path}`, { kind, path });

  for (const f of files) {
    const name = basename(f);
    if (name === "AGENTS.md") add("agents-md", f);
    else if (name === "CLAUDE.md" || name === "CLAUDE.local.md")
      add("claude-md", f);
    else if (f === "opencode.json" || f === "opencode.jsonc")
      add("opencode-json", f);
    else if (f === ".cursorrules") add("cursor", f);

    const top = f.split("/")[0];
    if (top === ".claude" && f.includes("/")) add("dot-claude", ".claude/");
    if (top === ".opencode" && f.includes("/")) add("opencode", ".opencode/");
    if (top === ".cursor" && f.includes("/")) add("cursor", ".cursor/");
  }
  return [...found.values()].sort((a, b) =>
    a.path < b.path ? -1 : a.path > b.path ? 1 : a.kind < b.kind ? -1 : 1,
  );
}

const DOC_NAMES =
  /^(README|CONTRIBUTING|ARCHITECTURE|SPEC|TASKS|CHANGELOG|SECURITY)(\.[a-z]+)?$/i;
export const MAX_DOCS = 100;

export function detectDocs(files: string[]): string[] {
  const docs = files.filter(
    (f) =>
      (!f.includes("/") && DOC_NAMES.test(f)) ||
      (/^docs?\//.test(f) && /\.(md|mdx|rst|adoc)$/i.test(f)),
  );
  return docs.sort().slice(0, MAX_DOCS);
}
