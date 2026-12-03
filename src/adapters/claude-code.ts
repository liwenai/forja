import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { type ForjaManifest, validateManifest } from "../core/manifest.js";
import {
  type Capability,
  coreRoleDefaults,
  listCoreTemplates,
  parseNeutral,
  readCoreTemplate,
} from "../core-content/index.js";
import {
  buildTemplateContext,
  type ContextExtras,
} from "../templates/context.js";
import { render } from "../templates/engine.js";
import {
  buildClaudeSettings,
  GUARD_PATH,
  stringifySettings,
} from "./claude-settings.js";
import { buildMcpConfig, MCP_PATH, mcpToolsFor } from "./claude-tools.js";
import type { GeneratedFile } from "./types.js";

const CLAUDE_TEMPLATE_DIR = fileURLToPath(
  new URL("../../templates/claude/", import.meta.url),
);

const TOOLS: Record<Capability, string[]> = {
  read: ["Read", "Glob", "Grep"],
  write: ["Edit", "Write"],
  shell: ["Bash"],
};

const yaml = (s: string): string => JSON.stringify(s);

function claudeAgent(
  id: string,
  description: string,
  capabilities: string[],
  body: string,
  extraTools: string[] = [],
): string {
  const tools = [
    ...capabilities.flatMap((c) => {
      const t = TOOLS[c as Capability];
      if (!t) throw new Error(`capacidad desconocida en ${id}: ${c}`);
      return t;
    }),
    ...extraTools,
  ];
  return `---\nname: ${id}\ndescription: ${yaml(description)}\ntools: ${tools.join(", ")}\nmodel: inherit\n---\n${body}`;
}

function claudeSkill(
  fm: Record<string, string | string[]>,
  body: string,
): string {
  const id = fm.id as string;
  const lines = [
    `name: ${id}`,
    `description: ${yaml(fm.description as string)}`,
  ];
  if (fm["argument-hint"])
    lines.push(`argument-hint: ${yaml(fm["argument-hint"] as string)}`);
  if (fm.agent && fm.agent !== "orchestrator")
    lines.push("context: fork", `agent: ${fm.agent as string}`);
  return `---\n${lines.join("\n")}\n---\n${body}`;
}

export class GenerationError extends Error {}

/**
 * Archivos del marco para Claude Code (SPEC §5, §7.6). Determinista: misma entrada → mismos bytes.
 * No escribe nada; el plan decide qué se crea, fusiona o respeta.
 */
export async function generateClaudeCode(
  m: ForjaManifest,
  extras: ContextExtras,
): Promise<GeneratedFile[]> {
  const valid = validateManifest(m, coreRoleDefaults(m.commands));
  if (!valid.ok) {
    throw new GenerationError(
      `forja.json inválido: ${valid.issues.map((i) => `${i.path} ${i.message}`).join("; ")}`,
    );
  }
  const ctx = buildTemplateContext(m, extras);
  const files: GeneratedFile[] = [];
  const add = (
    p: string,
    content: string,
    ownership: GeneratedFile["ownership"],
  ) => files.push({ path: p, content, ownership });
  const enabledTools = new Set(m.tools?.optional ?? []);

  for (const rel of await listCoreTemplates()) {
    const src = await readCoreTemplate(rel);
    if (rel === "AGENTS.md" || rel.startsWith("docs/")) {
      add(rel, render(src, ctx), "markers");
    } else if (rel.startsWith("project/")) {
      add(rel.slice("project/".length), render(src, ctx), "seed");
    } else if (rel.startsWith("bin/")) {
      add(`.forja/${rel}`, src, "owned");
    } else if (rel.startsWith("agents/") && !rel.startsWith("agents/_")) {
      const doc = parseNeutral(render(src, ctx));
      const id = doc.frontmatter.id as string;
      add(
        `.claude/agents/${id}.md`,
        claudeAgent(
          id,
          doc.frontmatter.description as string,
          doc.frontmatter.capabilities as string[],
          doc.body,
          mcpToolsFor(id, "core", enabledTools),
        ),
        "owned",
      );
    } else if (rel.startsWith("commands/")) {
      const doc = parseNeutral(render(src, ctx));
      const needs = doc.frontmatter["requires-tool"];
      if (typeof needs === "string" && !enabledTools.has(needs)) continue;
      add(
        `.claude/skills/${doc.frontmatter.id as string}/SKILL.md`,
        claudeSkill(doc.frontmatter, doc.body),
        "owned",
      );
    } else if (rel.startsWith("skills/feature-development/")) {
      add(`.claude/${rel}`, render(src, ctx), "owned");
    } else if (rel === "skills/domain-qa/SKILL.md") {
      const qaId = m.qaChecklists?.[0];
      if (qaId)
        add(`.claude/skills/${qaId}/SKILL.md`, render(src, ctx), "seed");
    } else if (rel !== "agents/_specialist.md") {
      throw new GenerationError(`plantilla del núcleo sin destino: ${rel}`);
    }
  }

  const specialistTpl = await readCoreTemplate("agents/_specialist.md");
  for (const role of m.roles.filter((r) => r.kind === "specialist")) {
    const doc = parseNeutral(render(specialistTpl, { ...ctx, role }));
    const caps = [
      "read",
      ...(role.permissions.write.length ? ["write"] : []),
      ...(role.permissions.bash.length ? ["shell"] : []),
    ];
    add(
      `.claude/agents/${role.id}.md`,
      claudeAgent(
        role.id,
        role.description,
        caps,
        doc.body,
        mcpToolsFor(role.id, "specialist", enabledTools),
      ),
      "seed",
    );
  }

  add(
    "CLAUDE.md",
    render(
      await readFile(path.join(CLAUDE_TEMPLATE_DIR, "CLAUDE.md"), "utf8"),
      ctx,
    ),
    "markers",
  );
  add(
    GUARD_PATH,
    await readFile(
      path.join(CLAUDE_TEMPLATE_DIR, "hooks", "forja-guard.mjs"),
      "utf8",
    ),
    "owned",
  );
  add(
    ".claude/settings.json",
    stringifySettings(buildClaudeSettings(m)),
    "settings",
  );
  const mcp = buildMcpConfig(enabledTools);
  if (mcp) add(MCP_PATH, `${JSON.stringify(mcp, null, 2)}\n`, "mcp");
  add("forja.json", `${JSON.stringify(m, null, 2)}\n`, "owned");

  const seen = new Set<string>();
  for (const f of files) {
    if (seen.has(f.path))
      throw new GenerationError(`ruta generada dos veces: ${f.path}`);
    seen.add(f.path);
  }
  return files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}
