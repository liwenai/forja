#!/usr/bin/env node
// Forja · forja-guard · Claude Code PreToolUse hook (SPEC §7.6).
// Enforces forja.json: writes per role, commands per role, commit with confirmation
// in the orchestrator, never push/deploy. No dependencies. Fails closed.
//
// Role: `agent_type` from the hook input (the subagent name). Without it = orchestrator
// (main session, supervised by the person and by Claude Code's permissions).
//
// Output: exit 0 with no output = normal permission flow · exit 2 + stderr = block
// · exit 0 + JSON permissionDecision "ask" = asks the person to confirm.
import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const WRITE_TOOLS = new Set(["Edit", "Write", "MultiEdit", "NotebookEdit"]);

/** Files only the person (or Forja) modifies. */
const PROTECTED = [
  /^\.git(\/|$)/,
  /^\.forja\/base(\/|$)/,
  /^\.claude\/hooks\/forja-guard\.mjs$/,
  /^\.claude\/settings\.json$/,
  /^forja\.json$/,
];

const DEPLOY = [
  /\b(npm|pnpm|yarn|bun)\s+publish\b/,
  /\b(docker|podman)\s+push\b/,
  /\bgh\s+(release|pr\s+merge|repo\s+delete)\b/,
  /\b(vercel|netlify|firebase|flyctl|fly|heroku|wrangler)\b[^|;&]*\b(deploy|--prod|publish)\b/,
  /\bkubectl\s+(apply|delete|rollout|scale|patch|replace)\b/,
  /\bhelm\s+(install|upgrade|uninstall|rollback)\b/,
  /\bterraform\s+(apply|destroy|import)\b/,
  /\bpulumi\s+(up|destroy)\b/,
];
const DESTRUCTIVE = [
  /\bgit\s+(?:-\S+\s+)*reset\s+(?:\S+\s+)*--hard\b/,
  /\bgit\s+(?:-\S+\s+)*clean\s+(?:\S+\s+)*-[a-z]*f/,
  /\brm\s+-[a-z]*r[a-z]*f|\brm\s+-[a-z]*f[a-z]*r/,
];
/** Dependency changes: never from a subagent (they are Critical changes). */
const DEPS_MUTATION = /\b(npm|pnpm|yarn|bun)\s+audit\s+fix\b/;
const FORCED_AUDIT_FIX = /\b(npm|pnpm|yarn|bun)\s+audit\s+fix\b.*--force\b/;

function deny(reason) {
  process.stderr.write(`forja-guard: ${reason}\n`);
  process.exit(2);
}

function ask(reason) {
  process.stdout.write(
    `${JSON.stringify({
      hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "ask", permissionDecisionReason: reason },
    })}\n`,
  );
  process.exit(0);
}

function globToRegExp(pattern) {
  let p = pattern.trim().replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+/, "");
  let re = "";
  for (let i = 0; i < p.length; i++) {
    const ch = p[i];
    if (ch === "*" && p[i + 1] === "*") {
      if (p[i + 2] === "/") {
        re += "(?:.*/)?";
        i += 2;
      } else {
        re += ".*";
        i += 1;
      }
    } else if (ch === "*") re += "[^/]*";
    else if (ch === "?") re += "[^/]";
    else re += ch.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}

/** Splits a compound command into subcommands (&&, ||, ;, |, &, newlines). */
export function splitCommand(command) {
  const parts = [];
  let cur = "";
  let quote = null;
  for (let i = 0; i < command.length; i++) {
    const ch = command[i];
    if (quote) {
      if (ch === "\\" && quote === '"' && i + 1 < command.length) {
        cur += ch + command[++i];
        continue;
      }
      if (ch === quote) quote = null;
      cur += ch;
    } else if (ch === "'" || ch === '"') {
      quote = ch;
      cur += ch;
    } else if (ch === ";" || ch === "\n" || ch === "|" || ch === "&") {
      if ((ch === "|" || ch === "&") && command[i + 1] === ch) i++;
      parts.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  parts.push(cur);
  return parts.map(normalizeCommand).filter(Boolean);
}

const WRAPPERS = new Set(["timeout", "time", "nice", "nohup", "stdbuf", "command", "builtin", "exec", "sudo", "env"]);
// RTK: `rtk test <cmd>`, `rtk err <cmd>` and `rtk summary <cmd>` run <cmd>; `rtk git …`, `rtk docker …`
// and the other proxies run the native command. The real command is always evaluated.
const RTK_RUNNERS = new Set(["test", "err", "summary"]);
const RTK_PROXIES = new Set([
  "git", "gh", "glab", "pnpm", "docker", "kubectl", "oc", "aws", "psql", "dotnet",
  "ls", "tree", "grep", "rg", "find", "wc", "wget", "ast-grep",
]);

/** Strips env assignments and wrappers (`FOO=1 timeout 5 rtk git push` → `git push`). */
function normalizeCommand(raw) {
  const words = raw.trim().replace(/^\(+|\)+$/g, "").trim().split(/\s+/).filter(Boolean);
  while (words.length) {
    const w = words[0];
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(w)) words.shift();
    else if (WRAPPERS.has(w)) {
      words.shift();
      while (words.length && (/^-/.test(words[0]) || /^\d+[smhd]?$/.test(words[0]))) words.shift();
    } else if (/(^|\/)rtk$/.test(w)) {
      let i = 1;
      while (i < words.length && /^-/.test(words[i])) i++;
      const sub = words[i];
      if (sub !== undefined && RTK_RUNNERS.has(sub)) words.splice(0, i + 1);
      else if (sub !== undefined && RTK_PROXIES.has(sub)) words.splice(0, i);
      else break;
    } else break;
  }
  return words.join(" ");
}

/** git subcommand ignoring global options (`git -C . push` → `push`). */
function gitSubcommand(cmd) {
  const words = cmd.split(/\s+/);
  if (!/(^|\/)git$/.test(words[0] ?? "")) return null;
  for (let i = 1; i < words.length; i++) {
    const w = words[i];
    if (w === "-C" || w === "-c" || w === "--git-dir" || w === "--work-tree" || w === "--namespace") {
      i++;
      continue;
    }
    if (w.startsWith("-")) continue;
    return w;
  }
  return null;
}

/** Matching in the style of Claude Code Bash(...) rules. */
export function bashAllowed(cmd, pattern) {
  const p = pattern.trim();
  const prefix = p.endsWith(":*") ? p.slice(0, -2) : p.endsWith(" *") ? p.slice(0, -2) : null;
  if (prefix !== null && !prefix.includes("*")) return cmd === prefix || cmd.startsWith(`${prefix} `);
  const re = new RegExp(`^${p.split("*").map((s) => s.replace(/[.+^${}()|[\]\\?]/g, "\\$&")).join(".*")}$`);
  return re.test(cmd);
}

function loadManifest(root) {
  try {
    return JSON.parse(readFileSync(path.join(root, "forja.json"), "utf8"));
  } catch {
    return null;
  }
}

function relativeToRoot(root, filePath) {
  const abs = path.resolve(root, filePath);
  const rel = path.relative(root, abs);
  if (rel === "" || rel.startsWith("..") || path.isAbsolute(rel)) return null;
  return rel.split(path.sep).join("/");
}

export function decide(input, root, manifest) {
  const tool = input.tool_name;
  const agent = typeof input.agent_type === "string" && input.agent_type ? input.agent_type : null;
  const isWrite = WRITE_TOOLS.has(tool);
  if (!isWrite && tool !== "Bash") return { action: "allow" };

  if (!manifest || !Array.isArray(manifest.roles)) {
    return { action: "deny", reason: "could not read forja.json; run `forja doctor`" };
  }
  const role = agent ? manifest.roles.find((r) => r && r.id === agent) : null;

  if (isWrite) {
    const target = input.tool_input?.file_path ?? input.tool_input?.notebook_path;
    if (typeof target !== "string" || !target) return { action: "deny", reason: "write without a path" };
    const rel = relativeToRoot(root, target);
    if (rel === null) {
      return agent ? { action: "deny", reason: `${agent} cannot write outside the project: ${target}` } : { action: "allow" };
    }
    if (PROTECTED.some((re) => re.test(rel))) {
      if (agent || rel.startsWith(".git/") || rel === ".git") {
        return { action: "deny", reason: `${rel} is protected; only the person or Forja modify it` };
      }
      return { action: "ask", reason: `${rel} is framework configuration; confirm the change` };
    }
    if (!agent) return { action: "allow" };
    if (!role) return { action: "deny", reason: `subagent "${agent}" is not in forja.json and cannot write` };
    const patterns = role.permissions?.write ?? [];
    if (patterns.some((p) => globToRegExp(p).test(rel))) return { action: "allow" };
    return {
      action: "deny",
      reason: `${agent} cannot write ${rel}; allowed: ${patterns.length ? patterns.join(", ") : "nothing (read-only)"}`,
    };
  }

  const command = String(input.tool_input?.command ?? "");
  const parts = splitCommand(command);
  let needsAsk = null;
  for (const cmd of parts) {
    const sub = gitSubcommand(cmd);
    if (sub === "push") return { action: "deny", reason: "push is always done by the person" };
    if (DEPLOY.some((re) => re.test(cmd))) return { action: "deny", reason: `publishing or deployment forbidden: ${cmd}` };
    if (DESTRUCTIVE.some((re) => re.test(cmd))) return { action: "deny", reason: `destructive command forbidden: ${cmd}` };
    if (FORCED_AUDIT_FIX.test(cmd)) return { action: "deny", reason: `audit with --force forbidden: ${cmd}` };
    if (agent && DEPS_MUTATION.test(cmd)) {
      return { action: "deny", reason: `${agent} cannot change dependencies (Critical change): ${cmd}` };
    }
    if (sub === "commit") {
      if (agent) return { action: "deny", reason: `${agent} cannot commit; the orchestrator prepares it (Gate 5)` };
      needsAsk = "Gate 5 · commit: confirm that you approve this commit";
      continue;
    }
    if (agent) {
      if (!role) return { action: "deny", reason: `subagent "${agent}" is not in forja.json and cannot use the shell` };
      const allowed = role.permissions?.bash ?? [];
      if (!allowed.some((p) => bashAllowed(cmd, p))) {
        return {
          action: "deny",
          reason: `${agent} cannot run "${cmd}"; allowed: ${allowed.length ? allowed.join(", ") : "no commands"}`,
        };
      }
    }
  }
  return needsAsk ? { action: "ask", reason: needsAsk } : { action: "allow" };
}

function main() {
  let raw = "";
  try {
    raw = readFileSync(0, "utf8");
  } catch {
    deny("could not read the hook input");
  }
  let input;
  try {
    input = JSON.parse(raw);
  } catch {
    deny("invalid hook input");
  }
  const root = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
  let result;
  try {
    result = decide(input, root, loadManifest(root));
  } catch (e) {
    deny(`internal error (${e instanceof Error ? e.message : String(e)}); blocked for safety`);
  }
  if (result.action === "deny") deny(result.reason);
  if (result.action === "ask") ask(result.reason);
  process.exit(0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main();
