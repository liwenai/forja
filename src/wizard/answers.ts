import path from "node:path";
import type { ForjaManifest, Role } from "../core/manifest.js";
import { coreRoleDefaults } from "../core-content/index.js";
import type { Diagnosis } from "../diagnose/index.js";
import type { ContextExtras } from "../templates/context.js";
import { toId } from "./suggest.js";

/** Version of the core content (independent of the CLI version). */
export const FRAMEWORK_VERSION = "0.1.0";

export type Runtime = "claude-code" | "opencode" | "codex";

export interface Answers {
  answersVersion: 1;
  runtime: Runtime;
  mode: "init" | "adopt";
  projectName?: string;
  stack?: {
    languages: string[];
    packageManager?: string;
    frameworks?: string[];
  };
  commands?: {
    test?: string | null;
    build?: string | null;
    lint?: string | null;
    audit?: string | null;
  };
  domain: string;
  users?: string[];
  priorities?: Partial<Record<"P0" | "P1" | "P2" | "P3", string[]>>;
  specialists?: Array<{
    id: string;
    description: string;
    write: string[];
    bash?: string[];
  }>;
  criticalRules?: string[];
  qaChecklist?: string;
  releaseTarget?: string;
  optionalTools?: Array<"context7" | "codegraph" | "mempalace" | "rtk">;
  existingInstructions?: "keep-as-legacy";
  dirtyTree?: "cancel" | "allow-untouched";
}

export function defaultAudit(
  packageManager: string | undefined,
): string | null {
  if (packageManager === "npm") return "npm audit --audit-level=high";
  if (packageManager === "pnpm") return "pnpm audit --audit-level high";
  return null;
}

type Cmd = "test" | "build" | "lint" | "audit";

/** Final command: explicit answer (null = none) or, if absent, the detected one. */
function command(
  a: Answers,
  d: Diagnosis | null,
  k: Cmd,
  pm: string | undefined,
): string | undefined {
  const explicit = a.commands?.[k];
  if (explicit === null) return undefined;
  if (typeof explicit === "string" && explicit.trim()) return explicit.trim();
  if (k === "audit") return defaultAudit(pm) ?? undefined;
  return d?.commands[k]?.command;
}

/** Runtimes forja.json already supports; Codex has no adapter yet. */
function manifestRuntime(r: Runtime): "claude-code" | "opencode" {
  if (r === "codex") throw new Error("Codex is not supported yet");
  return r;
}

/** answers.json (+ diagnosis) → forja.json and extra template data. */
export function answersToManifest(
  a: Answers,
  d: Diagnosis | null,
  root: string,
  today: string,
): { manifest: ForjaManifest; extras: ContextExtras } {
  const stack = a.stack ?? {
    languages: d?.stack.languages ?? [],
    ...(d?.stack.packageManager
      ? { packageManager: d.stack.packageManager }
      : {}),
    frameworks: d?.stack.frameworks ?? [],
  };
  const pm = stack.packageManager;
  const commands: ForjaManifest["commands"] = {};
  for (const k of ["test", "build", "lint", "audit"] as Cmd[]) {
    const c = command(a, d, k, pm);
    if (c) commands[k] = c;
  }

  const name = a.projectName?.trim() || path.basename(root);
  const core: Role[] = Object.entries(coreRoleDefaults(commands)).map(
    ([id, permissions]) => ({
      id,
      kind: "core",
      description: id,
      permissions,
    }),
  );
  const specialists: Role[] = (a.specialists ?? []).map((s) => ({
    id: s.id,
    kind: "specialist",
    description: s.description,
    permissions: { write: s.write, bash: s.bash ?? [] },
  }));

  const manifest: ForjaManifest = {
    framework: { version: FRAMEWORK_VERSION, language: "en" },
    project: { name, domain: a.domain.trim() },
    stack: {
      languages: stack.languages,
      ...(stack.packageManager ? { packageManager: stack.packageManager } : {}),
      ...(stack.frameworks?.length ? { frameworks: stack.frameworks } : {}),
    },
    commands,
    roles: [...core, ...specialists],
    qaChecklists: [a.qaChecklist ?? `${toId(name)}-qa`],
    runtimes: [manifestRuntime(a.runtime)],
    ...(a.releaseTarget && a.releaseTarget !== "none"
      ? { release: { target: a.releaseTarget } }
      : {}),
    ...(a.optionalTools?.length
      ? { tools: { optional: [...a.optionalTools].sort() } }
      : {}),
  };

  const extras: ContextExtras = {
    today,
    users: a.users ?? [],
    priorities: a.priorities ?? {},
    criticalRules: a.criticalRules ?? [],
    diagnosis: d ? { hash: d.treeHash.slice(0, 12) } : null,
  };
  return { manifest, extras };
}

/** Path of the persisted wizard context. */
export const CONTEXT_PATH = ".forja/context.json";

/** Persisted context: only what affects managed files (no date or diagnosis). */
export function stringifyContext(x: ContextExtras): string {
  const keep = {
    users: x.users ?? [],
    priorities: x.priorities ?? {},
    criticalRules: x.criticalRules ?? [],
    ...(x.qaItems ? { qaItems: x.qaItems } : {}),
  };
  return `${JSON.stringify(keep, null, 2)}\n`;
}
