import type { ForjaManifest } from "../core/manifest.js";
import { CORE_ROLE_DESCRIPTIONS } from "../core-content/index.js";

export interface ContextExtras {
  today: string;
  users?: string[];
  priorities?: Partial<Record<"P0" | "P1" | "P2" | "P3", string[]>>;
  criticalRules?: string[];
  qaItems?: string[];
  diagnosis?: { hash: string; sha?: string } | null;
}

const OPTIONAL_TOOLS = ["context7", "codegraph", "mempalace", "rtk"] as const;

function limitsOf(write: string[], bash: string[]): string {
  const w = write.length
    ? `Writes ${write.map((p) => `\`${p}\``).join(", ")}`
    : "Read-only";
  const b = bash.length
    ? `shell: ${bash.map((c) => `\`${c}\``).join(", ")}`
    : "no shell";
  return `${w}; ${b}.`;
}

/** Data the core templates receive. Every key always exists (missing variable = error). */
export function buildTemplateContext(
  m: ForjaManifest,
  x: ContextExtras,
): Record<string, unknown> {
  const enabled = OPTIONAL_TOOLS.filter((t) => m.tools?.optional?.includes(t));
  const stackSummary = [
    m.stack.languages.join(", "),
    m.stack.packageManager,
    ...(m.stack.frameworks ?? []),
  ]
    .filter(Boolean)
    .join(" · ");
  const qaId = m.qaChecklists?.[0] ?? null;
  const priorities = x.priorities ?? {};

  return {
    framework: { version: m.framework.version },
    project: { name: m.project.name, domain: m.project.domain },
    today: x.today,
    stack: { summary: stackSummary },
    commands: {
      test: m.commands.test ?? null,
      build: m.commands.build ?? null,
      lint: m.commands.lint ?? null,
      audit: m.commands.audit ?? null,
    },
    criticalRules: x.criticalRules ?? [],
    users: x.users ?? [],
    priorities: {
      P0: priorities.P0 ?? [],
      P1: priorities.P1 ?? [],
      P2: priorities.P2 ?? [],
      P3: priorities.P3 ?? [],
    },
    roles: m.roles.map((r) => ({
      id: r.id,
      description:
        r.kind === "core"
          ? (CORE_ROLE_DESCRIPTIONS[r.id]?.description ?? r.description)
          : r.description,
      limits:
        r.kind === "core"
          ? (CORE_ROLE_DESCRIPTIONS[r.id]?.limits ??
            limitsOf(r.permissions.write, r.permissions.bash))
          : limitsOf(r.permissions.write, r.permissions.bash),
    })),
    runtime: {
      claude: m.runtimes.includes("claude-code"),
      opencode: m.runtimes.includes("opencode"),
    },
    tools: {
      any: enabled.length > 0,
      enabled,
      ...Object.fromEntries(
        OPTIONAL_TOOLS.map((t) => [t, enabled.includes(t)]),
      ),
    },
    qaChecklist: qaId,
    qa: {
      id: qaId ?? "domain-qa",
      description: `QA checklist for ${m.project.domain}. Use it when reviewing a diff or before closing a task.`,
      items: x.qaItems ?? [],
    },
    release: { target: m.release?.target ?? null },
    diagnosis: x.diagnosis
      ? { hash: x.diagnosis.hash, sha: x.diagnosis.sha ?? null }
      : null,
  };
}
