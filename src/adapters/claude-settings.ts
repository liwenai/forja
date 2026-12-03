import type { ForjaManifest } from "../core/manifest.js";
import {
  enabledMcpServers,
  mcpAllowRules,
  RTK_READ_ONLY,
  rtkVariants,
} from "./claude-tools.js";

export const GUARD_PATH = ".claude/hooks/forja-guard.mjs";
export const GUARD_COMMAND =
  // biome-ignore lint/suspicious/noTemplateCurlyInString: variable de entorno que expande Claude Code
  'node "${CLAUDE_PROJECT_DIR}/.claude/hooks/forja-guard.mjs"';
export const GUARD_MATCHER = "Edit|Write|MultiEdit|NotebookEdit|Bash";

export interface ClaudeSettings {
  permissions?: {
    allow?: string[];
    ask?: string[];
    deny?: string[];
    [k: string]: unknown;
  };
  hooks?: Record<string, HookGroup[]>;
  [k: string]: unknown;
}

interface HookGroup {
  matcher?: string;
  hooks: Array<{ type: string; command?: string; [k: string]: unknown }>;
  [k: string]: unknown;
}

const READ_ONLY_GIT = [
  "git status",
  "git diff",
  "git log",
  "git show",
  "git rev-parse",
];
const SECURITY_CHECK = "node .forja/bin/check-security.mjs";

/** Regla Bash exacta y con argumentos: `Bash(npm test)`, `Bash(npm test *)`. */
function bashRules(cmd: string): string[] {
  const c = cmd.trim();
  if (c.endsWith(" *") || c.endsWith(":*")) return [`Bash(${c})`];
  return [`Bash(${c})`, `Bash(${c} *)`];
}

const unique = (xs: string[]): string[] => [...new Set(xs)];

/**
 * `.claude/settings.json` derivado de forja.json (SPEC §7.6, T-14).
 * Los permisos de settings son globales a la sesión; lo específico de cada rol lo aplica forja-guard.
 */
export function buildClaudeSettings(m: ForjaManifest): ClaudeSettings {
  const commandList = [
    m.commands.test,
    m.commands.build,
    m.commands.lint,
    m.commands.check,
    m.commands.audit,
  ].filter((c): c is string => Boolean(c));
  const roleBash = m.roles.flatMap((r) => r.permissions.bash);
  const enabled = new Set(m.tools?.optional ?? []);
  const rtk = enabled.has("rtk");
  const base = [...commandList, ...READ_ONLY_GIT, SECURITY_CHECK, ...roleBash];
  const allow = unique([
    ...base.flatMap(bashRules),
    ...(rtk
      ? [
          ...unique(base.flatMap(rtkVariants)).flatMap(bashRules),
          ...RTK_READ_ONLY.flatMap(bashRules),
        ]
      : []),
    ...mcpAllowRules(enabled),
  ]);
  const servers = enabledMcpServers(enabled);
  return {
    ...(servers.length ? { enabledMcpjsonServers: servers } : {}),
    permissions: {
      allow,
      ask: ["Bash(git commit *)", ...(rtk ? ["Bash(rtk git commit *)"] : [])],
      deny: [
        "Bash(git push *)",
        ...(rtk ? ["Bash(rtk git push *)"] : []),
        "Bash(git reset --hard *)",
        "Bash(git clean *)",
        "Bash(npm publish *)",
        "Bash(npm audit fix *)",
        "Read(./.env)",
        "Read(./.env.local)",
        "Read(./.env.*.local)",
        "Read(./.env.production)",
      ],
    },
    hooks: {
      PreToolUse: [
        {
          matcher: GUARD_MATCHER,
          hooks: [{ type: "command", command: GUARD_COMMAND }],
        },
      ],
    },
  };
}

function isForjaGroup(g: HookGroup): boolean {
  return (
    Array.isArray(g.hooks) &&
    g.hooks.some(
      (h) => typeof h.command === "string" && h.command.includes("forja-guard"),
    )
  );
}

/**
 * Une settings existentes con los de Forja sin quitar nada del usuario: añade reglas que falten
 * y reemplaza solo el grupo de hooks de forja-guard. Orden estable para que sea idempotente.
 */
export function mergeClaudeSettings(
  existing: ClaudeSettings | null,
  generated: ClaudeSettings,
): ClaudeSettings {
  if (!existing) return generated;
  const out: ClaudeSettings = { ...existing };
  const perms = { ...(existing.permissions ?? {}) };
  for (const key of ["allow", "ask", "deny"] as const) {
    const mine = Array.isArray(perms[key]) ? (perms[key] as string[]) : [];
    perms[key] = unique([...mine, ...(generated.permissions?.[key] ?? [])]);
  }
  out.permissions = perms;
  if (Array.isArray(generated.enabledMcpjsonServers)) {
    const mine = Array.isArray(existing.enabledMcpjsonServers)
      ? (existing.enabledMcpjsonServers as string[])
      : [];
    out.enabledMcpjsonServers = unique([
      ...mine,
      ...(generated.enabledMcpjsonServers as string[]),
    ]);
  }

  const hooks: Record<string, HookGroup[]> = { ...(existing.hooks ?? {}) };
  for (const [event, groups] of Object.entries(generated.hooks ?? {})) {
    const kept = (hooks[event] ?? []).filter((g) => !isForjaGroup(g));
    hooks[event] = [...kept, ...groups];
  }
  out.hooks = hooks;
  return out;
}

export function stringifySettings(s: ClaudeSettings): string {
  return `${JSON.stringify(s, null, 2)}\n`;
}
