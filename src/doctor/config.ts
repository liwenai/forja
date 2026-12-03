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

/** DOC-01: forja.json existe, cumple el esquema y su versión del marco es conocida. */
export const checkManifest: Check = async (ctx) => {
  const text = await ctx.read("forja.json");
  const f = (message: string, line?: number): Finding => ({
    check: "DOC-01",
    severity: "error",
    file: "forja.json",
    ...(line ? { line } : {}),
    message,
  });
  if (text === null) return [f("no existe; ejecuta forja adopt")];
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return [f(`JSON inválido: ${e instanceof Error ? e.message : String(e)}`)];
  }
  const v = validateSchema("forja", data);
  if (!v.ok) return v.issues.map((i) => f(`${i.path || "/"} ${i.message}`));
  const version = (data as { framework: { version: string } }).framework
    .version;
  if (!KNOWN_FRAMEWORK_VERSIONS.has(version)) {
    return [
      f(
        `versión del marco desconocida: ${version} (esta CLI conoce ${[...KNOWN_FRAMEWORK_VERSIONS].join(", ")})`,
        lineOf(text, version),
      ),
    ];
  }
  return [];
};

const FORBIDDEN_ALLOW =
  /\b(git\b.*\b(commit|push|merge|rebase|reset|tag)|(npm|pnpm|yarn|bun)\s+publish|docker\s+push|gh\s+release|deploy|kubectl|terraform|rm\s+-)/;

/** DOC-05: escritura amplia, comandos prohibidos, solapes entre roles y allow peligrosos en settings. */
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
      /* DOC-08 lo informa */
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
          message: `permiso demasiado amplio o prohibido en allow: ${rule}`,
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

/** DOC-07: comandos de forja.json que apuntan a scripts o targets inexistentes. */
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
        if (pkg === null) add("no hay package.json");
        else if (!pkg?.scripts?.[s.script])
          add(`package.json no tiene el script «${s.script}»`);
        continue;
      }
      const make = /^make\s+([A-Za-z0-9_.-]+)/.exec(part.trim());
      if (make) {
        const target = make[1] as string;
        if (makefile === null) add("no hay Makefile");
        else if (
          !new RegExp(`^${target.replace(/[.]/g, "\\.")}\\s*:`, "m").test(
            makefile,
          )
        )
          add(`el Makefile no tiene el target «${target}»`);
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
      /* se trata como ausente */
    }
  }
  return { extras: { today: "0000-00-00", ...saved }, found: text !== null };
}

/** DOC-08: `.claude/` y el bloque del orquestador en CLAUDE.md frente a lo que generaría forja.json. */
export const checkDerived: Check = async (ctx) => {
  const findings: Finding[] = [];
  const m = ctx.manifest;
  if (!m?.runtimes.includes("claude-code")) return findings;
  if (checkManifestRules(m, coreRoleDefaults(m.commands)).length)
    return findings; // DOC-05 ya lo informa
  const { extras, found } = await loadExtras(ctx);
  const hint = found
    ? ""
    : ` (falta ${CONTEXT_PATH}; repite forja adopt para regenerarlo)`;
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
      add(g.path, "falta; ejecuta forja adopt para regenerarlo");
      continue;
    }
    if (g.ownership === "owned" && existing !== g.content) {
      if (base !== null && existing === base)
        add(
          g.path,
          `no coincide con forja.json; ejecuta forja adopt para regenerarlo${hint}`,
        );
      else
        add(
          g.path,
          `editado a mano: difiere de lo que genera forja.json${hint}`,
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
        if (!c) add(g.path, `falta el bloque forja:core id=${b.id}`);
        else if (
          c.content !== b.content &&
          baseBlocks.get(b.id)?.content === c.content
        ) {
          add(
            g.path,
            `bloque ${b.id} no coincide con forja.json; ejecuta forja adopt${hint}`,
            c.line,
          );
        }
      }
    } else if (g.ownership === "settings") {
      let s: ClaudeSettings;
      try {
        s = JSON.parse(existing) as ClaudeSettings;
      } catch {
        add(g.path, "JSON inválido");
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
            `faltan reglas en permissions.${key}: ${missing.join(", ")}`,
          );
      }
      const hooked = (s.hooks?.PreToolUse ?? []).some((h) =>
        h.hooks?.some((x) => x.command === GUARD_COMMAND),
      );
      if (!hooked) add(g.path, "falta el hook PreToolUse de forja-guard");
    } else if (g.ownership === "mcp") {
      let have: { mcpServers?: Record<string, unknown> };
      try {
        have = JSON.parse(existing) as typeof have;
      } catch {
        add(g.path, "JSON inválido");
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
          `faltan servidores MCP de forja.json: ${missing.join(", ")}`,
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
        `subagente «${a[1]}» no está en forja.json: forja-guard le negará escribir y ejecutar`,
      );
    }
  }
  return findings;
};

/** DOC-10: bloques forja:core cambiados respecto a la copia base (aviso: se conservan al actualizar). */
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
          severity: "aviso",
          file,
          line: b.line,
          message: `bloque del núcleo ${b.id} editado; forja lo conservará y marcará conflicto al actualizar`,
        });
      }
    }
  }
  return findings;
};

/** DOC-12: posibles secretos en archivos del repo (solo archivo, línea y tipo). */
export const checkSecrets: Check = async (ctx) =>
  (await detectSecrets(ctx.root, ctx.files)).map((s) => ({
    check: "DOC-12" as const,
    severity: "aviso" as const,
    file: s.file,
    line: s.line,
    message: `posible secreto (${s.kind}); muévelo a una variable de entorno`,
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

/** DOC-13: frontmatter de `.claude/agents/*.md` y `.claude/skills/<n>/SKILL.md`. */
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
        "falta el frontmatter (--- en la primera línea); Claude Code lo cargaría sin campos",
        1,
      );
      continue;
    }
    let data: unknown;
    try {
      data = parseYaml(fm[1] as string);
    } catch (e) {
      add(
        `YAML inválido: ${(e instanceof Error ? e.message : String(e)).split("\n")[0]}`,
        2,
      );
      continue;
    }
    if (data === null || typeof data !== "object" || Array.isArray(data)) {
      add("el frontmatter no es un mapa clave: valor", 2);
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
          `campo desconocido «${k}» (Claude Code lo ignora en silencio)`,
          fieldLine(k),
        );
    for (const k of ["name", "description"]) {
      if (typeof d[k] !== "string" || !(d[k] as string).trim())
        add(`falta «${k}»`);
    }
    const expected = agent ?? skill;
    if (typeof d.name === "string" && d.name !== expected)
      add(`name «${d.name}» no coincide con «${expected}»`, fieldLine("name"));
    if (agent) {
      if (d.tools === undefined)
        add("falta «tools»: el subagente heredaría todas las herramientas");
      else if (
        toolList(d.tools).some(
          (t) => t === "Agent" || t === "Task" || t.startsWith("Agent("),
        )
      ) {
        add(
          "«Agent» en tools: un subagente no debe lanzar otros subagentes",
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
        `agent «${d.agent}» no existe en .claude/agents/`,
        fieldLine("agent"),
      );
    }
  }
  return findings;
};
