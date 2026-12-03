import {
  type SchemaIssue,
  type ValidationResult,
  validateSchema,
} from "./schema.js";

export type Runtime = "claude-code" | "opencode";

export interface RolePermissions {
  write: string[];
  bash: string[];
}

export interface Role {
  id: string;
  kind: "core" | "specialist";
  description: string;
  permissions: RolePermissions;
}

export interface ForjaManifest {
  framework: { version: string; language: "en" };
  project: { name: string; domain: string };
  stack: {
    languages: string[];
    packageManager?: string;
    frameworks?: string[];
  };
  commands: {
    test?: string;
    build?: string;
    lint?: string;
    check?: string;
    audit?: string;
  };
  roles: Role[];
  qaChecklists?: string[];
  runtimes: Runtime[];
  release?: { target: string };
  tools?: { optional?: string[] };
}

/** Core roles. The orchestrator is the main Claude Code session. */
export const CORE_ROLE_IDS = [
  "orchestrator",
  "requirement-analyst",
  "architect",
  "qa-reviewer",
  "security-auditor",
] as const;

/** Maximum permissions of each core role; forja.json can only restrict them (SPEC §6.1). */
export type CoreDefaults = Readonly<Record<string, RolePermissions>>;

const ORCHESTRATOR = "orchestrator";

function normalizePattern(p: string): string {
  return p.trim().replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+/, "");
}

const TOO_BROAD = new Set(["", "*", "**", "**/*", "*/**"]);

function writeIssue(pattern: string, roleId: string): string | null {
  const p = normalizePattern(pattern);
  if (TOO_BROAD.has(p)) return "write permission over the whole repository";
  if (p.split("/").some((seg) => seg === ".."))
    return "cannot leave the repository (`..`)";
  if (/^(\*\*\/)?\.git(\/|$)/.test(p)) return "cannot write to `.git`";
  if (roleId !== ORCHESTRATOR) {
    if (p === "forja.json" || /^(\*\*\/)?\.forja(\/|$)/.test(p)) {
      return "only the orchestrator writes `forja.json` and `.forja/`";
    }
  }
  return null;
}

/** Commands forbidden for every agent: commit, push, publishing and deployment (RNF-03). */
const FORBIDDEN_BASH: ReadonlyArray<[RegExp, string]> = [
  [/^\s*\*\s*$/, "wildcard over every command"],
  [
    /(^|\s)git(\s+-\S+(\s+\S+)?)*\s+(commit|push|merge|rebase|reset|tag)\b/,
    "git operations that change history or the remote",
  ],
  [/\b(npm|pnpm|yarn|bun)\s+publish\b/, "package publishing"],
  [/\b(docker|podman)\s+push\b/, "image publishing"],
  [/\bgh\s+(release|pr\s+merge)\b/, "publishing on GitHub"],
  [
    /\b(vercel|netlify|firebase|fly|flyctl|heroku|wrangler)\b.*\bdeploy\b|\bvercel\s+--prod\b/,
    "deployment",
  ],
  [
    /\bkubectl\s+(apply|delete|rollout)\b|\bhelm\s+(install|upgrade|uninstall)\b/,
    "Kubernetes deployment",
  ],
  [
    /\bterraform\s+(apply|destroy)\b|\bpulumi\s+(up|destroy)\b/,
    "infrastructure changes",
  ],
  [/\brm\s+-[a-z]*r[a-z]*f|\brm\s+-[a-z]*f[a-z]*r/, "forced recursive delete"],
];

function bashIssue(command: string): string | null {
  for (const [re, why] of FORBIDDEN_BASH) {
    if (re.test(command)) return `forbidden command: ${why}`;
  }
  return null;
}

/**
 * forja.json rules that JSON Schema cannot express (SPEC §6.1, principle 4).
 * `coreDefaults`: maximum permissions of the core roles, if known.
 */
export function checkManifestRules(
  m: ForjaManifest,
  coreDefaults?: CoreDefaults,
): SchemaIssue[] {
  const issues: SchemaIssue[] = [];
  const ids = new Map<string, number>();

  m.roles.forEach((role, i) => {
    const base = `/roles/${i}`;
    const prev = ids.get(role.id);
    if (prev !== undefined) {
      issues.push({
        path: `${base}/id`,
        message: `duplicate id (already used in /roles/${prev})`,
      });
    } else {
      ids.set(role.id, i);
    }

    const isCoreId = (CORE_ROLE_IDS as readonly string[]).includes(role.id);
    if (role.kind === "core" && !isCoreId) {
      issues.push({
        path: `${base}/kind`,
        message: `"${role.id}" is not a core role`,
      });
    }
    if (role.kind === "specialist" && isCoreId) {
      issues.push({
        path: `${base}/id`,
        message: `"${role.id}" is reserved for the core`,
      });
    }

    role.permissions.write.forEach((p, j) => {
      const why = writeIssue(p, role.id);
      if (why)
        issues.push({ path: `${base}/permissions/write/${j}`, message: why });
    });
    role.permissions.bash.forEach((c, j) => {
      const why = bashIssue(c);
      if (why)
        issues.push({ path: `${base}/permissions/bash/${j}`, message: why });
    });

    if (role.kind === "core" && coreDefaults?.[role.id]) {
      const max = coreDefaults[role.id] as RolePermissions;
      const allowedWrite = new Set(max.write.map(normalizePattern));
      const allowedBash = new Set(max.bash.map((c) => c.trim()));
      role.permissions.write.forEach((p, j) => {
        if (!allowedWrite.has(normalizePattern(p))) {
          issues.push({
            path: `${base}/permissions/write/${j}`,
            message: "widens core permissions; they can only be restricted",
          });
        }
      });
      role.permissions.bash.forEach((c, j) => {
        if (!allowedBash.has(c.trim())) {
          issues.push({
            path: `${base}/permissions/bash/${j}`,
            message: "widens core permissions; they can only be restricted",
          });
        }
      });
    }
  });

  // Principle 4: one writer per file. Two roles never share a write area.
  // The orchestrator is excluded: it coordinates and records evidence (TASKS.md, VERIFICATION.md).
  const writers = m.roles
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => r.id !== ORCHESTRATOR);
  for (let a = 0; a < writers.length; a++) {
    for (let b = a + 1; b < writers.length; b++) {
      const A = writers[a] as { r: Role; i: number };
      const B = writers[b] as { r: Role; i: number };
      for (const pa of A.r.permissions.write) {
        for (const pb of B.r.permissions.write) {
          if (patternsOverlap(pa, pb)) {
            issues.push({
              path: `/roles/${B.i}/permissions/write`,
              message: `"${B.r.id}" shares write access with "${A.r.id}" (${pa} ↔ ${pb})`,
            });
          }
        }
      }
    }
  }

  return issues;
}

function segmentToRegExp(seg: string): RegExp {
  const body = seg
    .split("")
    .map((ch) =>
      ch === "*"
        ? "[^/]*"
        : ch === "?"
          ? "[^/]"
          : ch.replace(/[.+^${}()|[\]\\]/g, "\\$&"),
    )
    .join("");
  return new RegExp(`^${body}$`);
}

const hasWildcard = (seg: string): boolean => /[*?]/.test(seg);

function segmentsOverlap(a: string, b: string): boolean {
  if (a === b) return true;
  const wa = hasWildcard(a);
  const wb = hasWildcard(b);
  if (!wa && !wb) return false;
  if (wa && !wb) return segmentToRegExp(a).test(b);
  if (!wa && wb) return segmentToRegExp(b).test(a);
  return true; // two wildcards in the same segment: assume overlap (conservative)
}

function globsOverlap(a: string[], b: string[]): boolean {
  if (a.length === 0 && b.length === 0) return true;
  const [ha, ...ta] = a;
  const [hb, ...tb] = b;
  if (ha === "**")
    return globsOverlap(ta, b) || (b.length > 0 && globsOverlap(a, tb));
  if (hb === "**")
    return globsOverlap(a, tb) || (a.length > 0 && globsOverlap(ta, b));
  if (ha === undefined || hb === undefined) return false;
  return segmentsOverlap(ha, hb) && globsOverlap(ta, tb);
}

/**
 * Is there any path matching both patterns? Segment by segment, with `**`.
 * Conservative: with wildcards in the same segment on both sides, assumes yes.
 */
export function patternsOverlap(a: string, b: string): boolean {
  return globsOverlap(
    normalizePattern(a).split("/"),
    normalizePattern(b).split("/"),
  );
}

/** Validates forja.json: schema and semantic rules. */
export function validateManifest(
  data: unknown,
  coreDefaults?: CoreDefaults,
): ValidationResult<ForjaManifest> {
  const schema = validateSchema<ForjaManifest>("forja", data);
  if (!schema.ok) return schema;
  const issues = checkManifestRules(schema.value, coreDefaults);
  return issues.length ? { ok: false, issues } : schema;
}
