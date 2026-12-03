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
  framework: { version: string; language: "es" };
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

/** Roles del núcleo. El orquestador es la sesión principal en Claude Code. */
export const CORE_ROLE_IDS = [
  "orchestrator",
  "requirement-analyst",
  "architect",
  "qa-reviewer",
  "security-auditor",
] as const;

/** Permisos máximos de cada rol del núcleo; forja.json solo puede restringirlos (SPEC §6.1). */
export type CoreDefaults = Readonly<Record<string, RolePermissions>>;

const ORCHESTRATOR = "orchestrator";

function normalizePattern(p: string): string {
  return p.trim().replace(/\\/g, "/").replace(/^\.\//, "").replace(/^\/+/, "");
}

const TOO_BROAD = new Set(["", "*", "**", "**/*", "*/**"]);

function writeIssue(pattern: string, roleId: string): string | null {
  const p = normalizePattern(pattern);
  if (TOO_BROAD.has(p)) return "permiso de escritura sobre todo el repositorio";
  if (p.split("/").some((seg) => seg === ".."))
    return "no puede salir del repositorio (`..`)";
  if (/^(\*\*\/)?\.git(\/|$)/.test(p)) return "no puede escribir en `.git`";
  if (roleId !== ORCHESTRATOR) {
    if (p === "forja.json" || /^(\*\*\/)?\.forja(\/|$)/.test(p)) {
      return "solo el orquestador escribe `forja.json` y `.forja/`";
    }
  }
  return null;
}

/** Comandos prohibidos para cualquier agente: commit, push, publicación y despliegue (RNF-03). */
const FORBIDDEN_BASH: ReadonlyArray<[RegExp, string]> = [
  [/^\s*\*\s*$/, "comodín sobre todos los comandos"],
  [
    /(^|\s)git(\s+-\S+(\s+\S+)?)*\s+(commit|push|merge|rebase|reset|tag)\b/,
    "operaciones de git que cambian historia o remoto",
  ],
  [/\b(npm|pnpm|yarn|bun)\s+publish\b/, "publicación de paquetes"],
  [/\b(docker|podman)\s+push\b/, "publicación de imágenes"],
  [/\bgh\s+(release|pr\s+merge)\b/, "publicación en GitHub"],
  [
    /\b(vercel|netlify|firebase|fly|flyctl|heroku|wrangler)\b.*\bdeploy\b|\bvercel\s+--prod\b/,
    "despliegue",
  ],
  [
    /\bkubectl\s+(apply|delete|rollout)\b|\bhelm\s+(install|upgrade|uninstall)\b/,
    "despliegue en Kubernetes",
  ],
  [
    /\bterraform\s+(apply|destroy)\b|\bpulumi\s+(up|destroy)\b/,
    "cambios de infraestructura",
  ],
  [
    /\brm\s+-[a-z]*r[a-z]*f|\brm\s+-[a-z]*f[a-z]*r/,
    "borrado recursivo forzado",
  ],
];

function bashIssue(command: string): string | null {
  for (const [re, why] of FORBIDDEN_BASH) {
    if (re.test(command)) return `comando prohibido: ${why}`;
  }
  return null;
}

/**
 * Reglas de forja.json que JSON Schema no expresa (SPEC §6.1, principio 4).
 * `coreDefaults`: permisos máximos de los roles del núcleo, si se conocen.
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
        message: `id duplicado (ya usado en /roles/${prev})`,
      });
    } else {
      ids.set(role.id, i);
    }

    const isCoreId = (CORE_ROLE_IDS as readonly string[]).includes(role.id);
    if (role.kind === "core" && !isCoreId) {
      issues.push({
        path: `${base}/kind`,
        message: `"${role.id}" no es un rol del núcleo`,
      });
    }
    if (role.kind === "specialist" && isCoreId) {
      issues.push({
        path: `${base}/id`,
        message: `"${role.id}" está reservado para el núcleo`,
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
            message:
              "amplía los permisos del núcleo; solo se pueden restringir",
          });
        }
      });
      role.permissions.bash.forEach((c, j) => {
        if (!allowedBash.has(c.trim())) {
          issues.push({
            path: `${base}/permissions/bash/${j}`,
            message:
              "amplía los permisos del núcleo; solo se pueden restringir",
          });
        }
      });
    }
  });

  // Principio 4: un solo escritor por archivo. Dos roles no comparten zona de escritura.
  // El orquestador queda fuera: coordina y registra evidencia (TASKS.md, VERIFICATION.md).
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
              message: `"${B.r.id}" comparte escritura con "${A.r.id}" (${pa} ↔ ${pb})`,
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
  return true; // dos comodines en el mismo segmento: se asume solape (conservador)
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
 * ¿Existe alguna ruta que coincida con ambos patrones? Segmento a segmento, con `**`.
 * Conservador: ante comodines en el mismo segmento de ambos lados, asume que sí.
 */
export function patternsOverlap(a: string, b: string): boolean {
  return globsOverlap(
    normalizePattern(a).split("/"),
    normalizePattern(b).split("/"),
  );
}

/** Valida forja.json: esquema y reglas semánticas. */
export function validateManifest(
  data: unknown,
  coreDefaults?: CoreDefaults,
): ValidationResult<ForjaManifest> {
  const schema = validateSchema<ForjaManifest>("forja", data);
  if (!schema.ok) return schema;
  const issues = checkManifestRules(schema.value, coreDefaults);
  return issues.length ? { ok: false, issues } : schema;
}
