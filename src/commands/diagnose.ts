import { redact } from "../core/redact.js";
import type { Diagnostico } from "../diagnose/index.js";

const dash = "—";

/** Bloque "Detectado" del asistente (SPEC §7.0). */
export function formatDiagnostico(d: Diagnostico): string {
  const stack = [
    d.stack.languages.join(", ") || dash,
    d.stack.packageManager,
    ...d.stack.frameworks,
  ]
    .filter(Boolean)
    .join(" · ");
  const cmd = (k: "test" | "build" | "lint") => {
    const c = d.commands[k];
    return `${k}: ${c ? `${c.command}${c.confidence === "low" ? " (?)" : ""}` : dash}`;
  };
  const ci = d.ci.length
    ? `${[...new Set(d.ci.map((c) => c.provider))].join(", ")} (${d.ci.length} archivo${d.ci.length > 1 ? "s" : ""})`
    : dash;
  const agents = d.agentConfig.length
    ? d.agentConfig.map((a) => a.path).join(", ")
    : dash;
  const git = d.git.isRepo
    ? `rama ${d.git.branch ?? "(sin rama)"} · ${d.git.dirty?.length ?? 0} archivo(s) sin commit`
    : "no es un repositorio git";

  const lines = [
    "Detectado",
    `  Stack       ${stack}${d.stack.monorepo ? " · monorepo" : ""}`,
    `  Comandos    ${cmd("test")} · ${cmd("build")} · ${cmd("lint")}`,
    `  CI          ${ci}`,
    `  Release     ${d.releaseHints.join(", ") || dash}`,
    `  Agentes     ${agents}`,
    `  Docs        ${d.docs.length} archivo(s)`,
    `  Git         ${git}`,
  ];
  if (d.secrets.length) {
    lines.push(`  ⚠ Secretos  ${d.secrets.length} posible(s):`);
    for (const s of d.secrets.slice(0, 10))
      lines.push(`              ${s.file}:${s.line} (${s.kind})`);
    if (d.secrets.length > 10)
      lines.push(`              … y ${d.secrets.length - 10} más`);
  }
  return redact(`${lines.join("\n")}\n`);
}
