import { parse as parseYaml } from "yaml";
import { generateClaudeCode } from "../adapters/claude-code.js";
import {
  type ClaudeSettings,
  GUARD_COMMAND,
} from "../adapters/claude-settings.js";
import { CORE_ROLE_IDS, checkManifestRules } from "../core/manifest.js";
import { validateSchema } from "../core/schema.js";
import { coreRoleDefaults } from "../core-content/index.js";
import { detectSecrets } from "../diagnose/secrets.js";
import { blocksOf, parseDocument } from "../merge/blocks.js";
import { BASE_DIR } from "../plan/plan.js";
import type { ContextExtras } from "../templates/context.js";
import { CONTEXT_PATH, FRAMEWORK_VERSION } from "../wizard/answers.js";
import { type Check, type Finding, lineOf } from "./types.js";

export const KNOWN_FRAMEWORK_VERSIONS = new Set([FRAMEWORK_VERSION]);

/** DOC-01: forja.json exists, matches the schema and its framework version is known. */
export const checkManifest: Check = async (ctx) => {
  const text = await ctx.read("forja.json");
  const f = (message: string, line?: number): Finding => ({
    check: "DOC-01",
    severity: "error",
    file: "forja.json",
    ...(line ? { line } : {}),
    message,
  });
  if (text === null) return [f("missing; run forja adopt")];
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return [f(`invalid JSON: ${e instanceof Error ? e.message : String(e)}`)];
  }
  const v = validateSchema("forja", data);
  if (!v.ok) return v.issues.map((i) => f(`${i.path || "/"} ${i.message}`));
  const version = (data as { framework: { version: string } }).framework
    .version;
  if (!KNOWN_FRAMEWORK_VERSIONS.has(version)) {
    return [
      f(
        `unknown framework version: ${version} (this CLI knows ${[...KNOWN_FRAMEWORK_VERSIONS].join(", ")})`,
        lineOf(text, version),
      ),
    ];
  }
  return [];
};

const FORBIDDEN_ALLOW =
  /\b(git\b.*\b(commit|push|merge|rebase|reset|tag)|(npm|pnpm|yarn|bun)\s+publish|docker\s+push|gh\s+release|deploy|kubectl|terraform|rm\s+-)/;

/** DOC-05: broad writes, forbidden commands, overlapping roles and dangerous allow rules in settings. */
export const checkPermissions: Check = async (ctx) => {
  const findings: Finding[] = [];
  const m = ctx.manifest;
  if (m) {
    const text = (await ctx.read("forja.json")) ?? "";
    for (const i of checkManifestRules(m, coreRoleDefaults(m.commands))) {
      const role = /^\/roles\/(\d+)/.exec(i.path);
      const id = role ? m.roles[Number(role[1])]?.id : undefined;
      findings.push({
        check: "DOC-05",
        severity: "error",
        file: "forja.json",
        ...(id && lineOf(text, `"${id}"`)
          ? { line: lineOf(text, `"${id}"`) as number }
          : {}),
        message: `${id ? `${id}: ` : ""}${i.message}`,
      });
    }
  }
  const settingsText = await ctx.read(".claude/settings.json");
  if (settingsText !== null) {
    let s: ClaudeSettings | null = null;
    try {
      s = JSON.parse(settingsText) as ClaudeSettings;
    } catch {
      /* reported by DOC-08 */
    }
    for (const rule of s?.permissions?.allow ?? []) {
      const cmd = /^Bash\((.*)\)$/.exec(rule)?.[1];
      if (
        rule === "Bash" ||
        rule === "Bash(*)" ||
        (cmd !== undefined && FORBIDDEN_ALLOW.test(cmd))
      ) {
        findings.push({
          check: "DOC-05",
          severity: "error",
          file: ".claude/settings.json",
          ...(lineOf(settingsText, JSON.stringify(rule))
            ? { line: lineOf(settingsText, JSON.stringify(rule)) as number }
            : {}),
          message: `allow rule too broad or forbidden: ${rule}`,
        });
      }
    }
  }
  return findings;
};

const RUNNER_BUILTINS = new Set([
  "install",
  "i",
  "ci",
  "add",
  "remove",
  "exec",
  "dlx",
  "x",
  "why",
  "audit",
  "outdated",
  "ls",
  "list",
  "init",
  "create",
  "publish",
  "pack",
  "link",
  "update",
  "up",
  "upgrade",
]);

function scriptOf(command: string): { runner: string; script: string } | null {
  const tokens = command.trim().split(/\s+/);
  const [runner, a, b] = tokens;
  if (!runner || !["npm", "pnpm", "yarn", "bun"].includes(runner) || !a)
    return null;
  if (a === "test" || a === "t" || a === "tst")
    return { runner, script: "test" };
  if ((a === "run" || a === "run-script") && b) return { runner, script: b };
  if (runner !== "npm" && !a.startsWith("-") && !RUNNER_BUILTINS.has(a))
    return { runner, script: a };
  return null;
}

/** DOC-07: forja.json commands that point to missing scripts or targets. */
export const checkCommands: Check = async (ctx) => {
  const findings: Finding[] = [];
  const m = ctx.manifest;
  if (!m) return findings;
  const forja = (await ctx.read("forja.json")) ?? "";
  let pkg: { scripts?: Record<string, string> } | null | undefined;
  const makefile = await ctx.read("Makefile");
  for (const [kind, command] of Object.entries(m.commands)) {
    if (!command) continue;
    const add = (why: string) =>
      findings.push({
        check: "DOC-07",
        severity: "error",
        file: "forja.json",
        ...(lineOf(forja, JSON.stringify(command))
          ? { line: lineOf(forja, JSON.stringify(command)) as number }
          : {}),
        message: `commands.${kind} «${command}»: ${why}`,
      });
    for (const part of command.split(/\s*&&\s*/)) {
      const s = scriptOf(part);
      if (s) {
        if (pkg === undefined) {
          const t = await ctx.read("package.json");
          try {
            pkg = t === null ? null : (JSON.parse(t) as typeof pkg);
          } catch {
            pkg = null;
          }
        }
        if (pkg === null) add("there is no package.json");
        else if (!pkg?.scripts?.[s.script])
          add(`package.json has no script «${s.script}»`);
        continue;
      }
      const make = /^make\s+([A-Za-z0-9_.-]+)/.exec(part.trim());
      if (make) {
        const target = make[1] as string;
        if (makefile === null) add("there is no Makefile");
        else if (
          !new RegExp(`^${target.replace(/[.]/g, "\\.")}\\s*:`, "m").test(
            makefile,
          )
        )
          add(`the Makefile has no target «${target}»`);
      }
    }
  }
  return findings;
};

async function loadExtras(ctx: {
  read(p: string): Promise<string | null>;
}): Promise<{ extras: ContextExtras; found: boolean }> {
  const text = await ctx.read(CONTEXT_PATH);
  let saved: Partial<ContextExtras> = {};
  if (text !== null) {
    try {
      saved = JSON.parse(text) as Partial<ContextExtras>;
    } catch {
      /* treated as missing */
    }
  }
  return { extras: { today: "0000-00-00", ...saved }, found: text !== null };
}

/** DOC-08: `.claude/` and the orchestrator block in CLAUDE.md versus what forja.json would generate. */
export const checkDerived: Check = async (ctx) => {
  const findings: Finding[] = [];
  const m = ctx.manifest;
  if (!m?.runtimes.includes("claude-code")) return findings;
  if (checkManifestRules(m, coreRoleDefaults(m.commands)).length)
    return findings; // already reported by DOC-05
  const { extras, found } = await loadExtras(ctx);
  const hint = found
    ? ""
    : ` (${CONTEXT_PATH} is missing; run forja adopt again to regenerate it)`;
  const add = (file: string, message: string, line?: number) =>
    findings.push({
      check: "DOC-08",
      severity: "error",
      file,
      ...(line ? { line } : {}),
      message,
    });

  const generated = await generateClaudeCode(m, extras);
  for (const g of generated) {
    if (
      !g.path.startsWith(".claude/") &&
      g.path !== "CLAUDE.md" &&
      g.path !== ".mcp.json"
    )
      continue;
    const existing = await ctx.read(g.path);
    const base = await ctx.read(`${BASE_DIR}/${g.path}`);
    if (existing === null) {
      add(g.path, "missing; run forja adopt to regenerate it");
      continue;
    }
    if (g.ownership === "owned" && existing !== g.content) {
      if (base !== null && existing === base)
        add(
          g.path,
          `does not match forja.json; run forja adopt to regenerate it${hint}`,
        );
      else
        add(
          g.path,
          `edited by hand: differs from what forja.json generates${hint}`,
        );
    } else if (g.ownership === "markers") {
      const cur = new Map(
        blocksOf(parseDocument(existing), "core").map((b) => [b.id, b]),
      );
      const baseBlocks =
        base === null
          ? new Map()
          : new Map(
              blocksOf(parseDocument(base), "core").map((b) => [b.id, b]),
            );
      for (const b of blocksOf(parseDocument(g.content), "core")) {
        const c = cur.get(b.id);
        if (!c) add(g.path, `missing block forja:core id=${b.id}`);
        else if (
          c.content !== b.content &&
          baseBlocks.get(b.id)?.content === c.content
        ) {
          add(
            g.path,
            `block ${b.id} does not match forja.json; run forja adopt${hint}`,
            c.line,
          );
        }
      }
    } else if (g.ownership === "settings") {
      let s: ClaudeSettings;
      try {
        s = JSON.parse(existing) as ClaudeSettings;
      } catch {
        add(g.path, "invalid JSON");
        continue;
      }
      const want = JSON.parse(g.content) as ClaudeSettings;
      for (const key of ["allow", "ask", "deny"] as const) {
        const have = new Set(s.permissions?.[key] ?? []);
        const missing = (want.permissions?.[key] ?? []).filter(
          (r) => !have.has(r),
        );
        if (missing.length)
          add(
            g.path,
            `missing rules in permissions.${key}: ${missing.join(", ")}`,
          );
      }
      const hooked = (s.hooks?.PreToolUse ?? []).some((h) =>
        h.hooks?.some((x) => x.command === GUARD_COMMAND),
      );
      if (!hooked) add(g.path, "missing forja-guard PreToolUse hook");
    } else if (g.ownership === "mcp") {
      let have: { mcpServers?: Record<string, unknown> };
      try {
        have = JSON.parse(existing) as typeof have;
      } catch {
        add(g.path, "invalid JSON");
        continue;
      }
      const want = Object.keys(
        (JSON.parse(g.content) as { mcpServers: Record<string, unknown> })
          .mcpServers,
      );
      const missing = want.filter((n) => !have.mcpServers?.[n]);
      if (missing.length)
        add(
          g.path,
          `missing MCP servers from forja.json: ${missing.join(", ")}`,
        );
    }
  }

  const roles = new Set<string>([
    ...m.roles.map((r) => r.id),
    ...CORE_ROLE_IDS,
  ]);
  for (const f of ctx.files) {
    const a = /^\.claude\/agents\/([^/]+)\.md$/.exec(f);
    if (a && !roles.has(a[1] as string)) {
      add(
        f,
        `subagent «${a[1]}» is not in forja.json: forja-guard will deny it writes and commands`,
      );
    }
  }
  return findings;
};

/** DOC-10: forja:core blocks changed from the base copy (warning: they are kept on update). */
export const checkCoreEdits: Check = async (ctx) => {
  const findings: Finding[] = [];
  const prefix = `${BASE_DIR}/`;
  for (const basePath of ctx.files.filter(
    (f) => f.startsWith(prefix) && f.endsWith(".md"),
  )) {
    const file = basePath.slice(prefix.length);
    const [cur, base] = [await ctx.read(file), await ctx.read(basePath)];
    if (cur === null || base === null) continue;
    const baseBlocks = new Map(
      blocksOf(parseDocument(base), "core").map((b) => [b.id, b.content]),
    );
    for (const b of blocksOf(parseDocument(cur), "core")) {
      const was = baseBlocks.get(b.id);
      if (was !== undefined && was !== b.content) {
        findings.push({
          check: "DOC-10",
          severity: "warning",
          file,
          line: b.line,
          message: `core block ${b.id} edited; forja will keep it and flag a conflict on update`,
        });
      }
    }
  }
  return findings;
};

/** DOC-12: possible secrets in repository files (file, line and kind only). */
export const checkSecrets: Check = async (ctx) =>
  (await detectSecrets(ctx.root, ctx.files)).map((s) => ({
    check: "DOC-12" as const,
    severity: "warning" as const,
    file: s.file,
    line: s.line,
    message: `possible secret (${s.kind}); move it to an environment variable`,
  }));

const AGENT_FIELDS = new Set([
  "name",
  "description",
  "tools",
  "disallowedTools",
  "model",
  "permissionMode",
  "maxTurns",
  "skills",
  "mcpServers",
  "hooks",
  "isolation",
  "color",
  "memory",
  "effort",
  "background",
  "initialPrompt",
]);
const SKILL_FIELDS = new Set([
  "name",
  "description",
  "when_to_use",
  "argument-hint",
  "arguments",
  "disable-model-invocation",
  "user-invocable",
  "allowed-tools",
  "disallowed-tools",
  "model",
  "context",
  "agent",
  "hooks",
  "paths",
  "effort",
  "license",
  "version",
  "metadata",
  "compatibility",
]);
const BUILTIN_AGENTS = new Set(["general-purpose", "Explore", "Plan"]);

function toolList(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(String);
  if (typeof v === "string")
    return v
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  return [];
}

/** DOC-13: frontmatter of `.claude/agents/*.md` and `.claude/skills/<n>/SKILL.md`. */
export const checkFrontmatter: Check = async (ctx) => {
  const findings: Finding[] = [];
  const agents = new Set(
    ctx.files
      .map((f) => /^\.claude\/agents\/([^/]+)\.md$/.exec(f)?.[1])
      .filter((x): x is string => Boolean(x)),
  );
  for (const file of ctx.files) {
    const agent = /^\.claude\/agents\/([^/]+)\.md$/.exec(file)?.[1];
    const skill = /^\.claude\/skills\/([^/]+)\/SKILL\.md$/.exec(file)?.[1];
    if (!agent && !skill) continue;
    const text = (await ctx.read(file))?.replace(/\r\n?/g, "\n");
    if (text === undefined || text === null) continue;
    const add = (message: string, line?: number) =>
      findings.push({
        check: "DOC-13",
        severity: "error",
        file,
        ...(line ? { line } : {}),
        message,
      });
    const fm = /^---\n([\s\S]*?)\n---(\n|$)/.exec(text);
    if (!fm) {
      add(
        "missing frontmatter (--- on the first line); Claude Code would load it without fields",
        1,
      );
      continue;
    }
    let data: unknown;
    try {
      data = parseYaml(fm[1] as string);
    } catch (e) {
      add(
        `invalid YAML: ${(e instanceof Error ? e.message : String(e)).split("\n")[0]}`,
        2,
      );
      continue;
    }
    if (data === null || typeof data !== "object" || Array.isArray(data)) {
      add("the frontmatter is not a key: value map", 2);
      continue;
    }
    const d = data as Record<string, unknown>;
    const fieldLine = (k: string) => {
      const i = (fm[1] as string)
        .split("\n")
        .findIndex((l) => l.startsWith(`${k}:`));
      return i === -1 ? undefined : i + 2;
    };
    const known = agent ? AGENT_FIELDS : SKILL_FIELDS;
    for (const k of Object.keys(d))
      if (!known.has(k))
        add(
          `unknown field «${k}» (Claude Code silently ignores it)`,
          fieldLine(k),
        );
    for (const k of ["name", "description"]) {
      if (typeof d[k] !== "string" || !(d[k] as string).trim())
        add(`missing «${k}»`);
    }
    const expected = agent ?? skill;
    if (typeof d.name === "string" && d.name !== expected)
      add(`name «${d.name}» does not match «${expected}»`, fieldLine("name"));
    if (agent) {
      if (d.tools === undefined)
        add("missing «tools»: the subagent would inherit every tool");
      else if (
        toolList(d.tools).some(
          (t) => t === "Agent" || t === "Task" || t.startsWith("Agent("),
        )
      ) {
        add(
          "«Agent» in tools: a subagent must not launch other subagents",
          fieldLine("tools"),
        );
      }
    } else if (
      d.context === "fork" &&
      typeof d.agent === "string" &&
      !agents.has(d.agent) &&
      !BUILTIN_AGENTS.has(d.agent)
    ) {
      add(
        `agent «${d.agent}» does not exist in .claude/agents/`,
        fieldLine("agent"),
      );
    }
  }
  return findings;
};
