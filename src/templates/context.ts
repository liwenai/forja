import type { ForjaManifest } from "../core/manifest.js";
import { CORE_ROLE_DESCRIPTIONS } from "../core-content/index.js";

export interface ContextExtras {
  today: string;
  users?: string[];
  priorities?: Partial<Record<"P0" | "P1" | "P2" | "P3", string[]>>;
  criticalRules?: string[];
  qaItems?: string[];
  diagnostico?: { hash: string; sha?: string } | null;
}

const OPTIONAL_TOOLS = ["context7", "codegraph", "mempalace", "rtk"] as const;

function limitsOf(write: string[], bash: string[]): string {
  const w = write.length
    ? `Escribe ${write.map((p) => `\`${p}\``).join(", ")}`
    : "Solo lectura";
  const b = bash.length
    ? `shell: ${bash.map((c) => `\`${c}\``).join(", ")}`
    : "sin shell";
  return `${w}; ${b}.`;
}

/** Datos que reciben las plantillas del núcleo. Todas las claves existen siempre (variable ausente = error). */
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
      id: qaId ?? "dominio-qa",
      description: `Checklist de QA de ${m.project.domain}. Úsala al revisar un diff o antes de cerrar una tarea.`,
      items: x.qaItems ?? [],
    },
    release: { target: m.release?.target ?? null },
    diagnostico: x.diagnostico
      ? { hash: x.diagnostico.hash, sha: x.diagnostico.sha ?? null }
      : null,
  };
}
