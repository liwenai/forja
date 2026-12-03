import { redact } from "../core/redact.js";
import type { Diagnosis } from "../diagnose/index.js";

const dash = "—";

/** The wizard's "Detected" block (SPEC §7.0). */
export function formatDiagnosis(d: Diagnosis): string {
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
    ? `${[...new Set(d.ci.map((c) => c.provider))].join(", ")} (${d.ci.length} file${d.ci.length > 1 ? "s" : ""})`
    : dash;
  const agents = d.agentConfig.length
    ? d.agentConfig.map((a) => a.path).join(", ")
    : dash;
  const git = d.git.isRepo
    ? `branch ${d.git.branch ?? "(no branch)"} · ${d.git.dirty?.length ?? 0} uncommitted file(s)`
    : "not a git repository";

  const lines = [
    "Detected",
    `  Stack       ${stack}${d.stack.monorepo ? " · monorepo" : ""}`,
    `  Commands    ${cmd("test")} · ${cmd("build")} · ${cmd("lint")}`,
    `  CI          ${ci}`,
    `  Release     ${d.releaseHints.join(", ") || dash}`,
    `  Agents      ${agents}`,
    `  Docs        ${d.docs.length} file(s)`,
    `  Git         ${git}`,
  ];
  if (d.secrets.length) {
    lines.push(`  ⚠ Secrets   ${d.secrets.length} possible:`);
    for (const s of d.secrets.slice(0, 10))
      lines.push(`              ${s.file}:${s.line} (${s.kind})`);
    if (d.secrets.length > 10)
      lines.push(`              … and ${d.secrets.length - 10} more`);
  }
  return redact(`${lines.join("\n")}\n`);
}
