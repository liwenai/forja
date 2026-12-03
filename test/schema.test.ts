import { describe, expect, it } from "vitest";
import {
  type CoreDefaults,
  type ForjaManifest,
  patternsOverlap,
  validateManifest,
} from "../src/core/manifest.js";
import { validateSchema } from "../src/core/schema.js";

function manifest(overrides: Partial<ForjaManifest> = {}): ForjaManifest {
  return {
    framework: { version: "0.1.0", language: "es" },
    project: { name: "mi-proyecto", domain: "juego de plataformas" },
    stack: { languages: ["typescript"], packageManager: "npm" },
    commands: { test: "npm test", build: "npm run build" },
    roles: [
      {
        id: "requirement-analyst",
        kind: "core",
        description: "Escribe la spec",
        permissions: { write: ["docs/specs/*/SPEC.md"], bash: [] },
      },
      {
        id: "architect",
        kind: "core",
        description: "Escribe el plan",
        permissions: { write: ["docs/specs/*/PLAN.md"], bash: [] },
      },
      {
        id: "physics-dev",
        kind: "specialist",
        description: "Física",
        permissions: {
          write: ["src/physics/**", "test/physics/**"],
          bash: ["npm test"],
        },
      },
    ],
    runtimes: ["claude-code"],
    ...overrides,
  };
}

const withRole = (role: ForjaManifest["roles"][number]) =>
  manifest({ roles: [...manifest().roles, role] });

const specialist = (id: string, write: string[], bash: string[] = []) => ({
  id,
  kind: "specialist" as const,
  description: id,
  permissions: { write, bash },
});

describe("esquema forja.json", () => {
  it("acepta un manifiesto válido", () => {
    expect(validateManifest(manifest()).ok).toBe(true);
  });

  it("señala campo obligatorio con su ruta", () => {
    const { runtimes: _omit, ...rest } = manifest();
    const r = validateSchema("forja", rest);
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(r.issues).toContainEqual({
        path: "/runtimes",
        message: "campo obligatorio",
      });
  });

  it("rechaza campos desconocidos", () => {
    const r = validateSchema("forja", { ...manifest(), extra: true });
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(r.issues).toContainEqual({
        path: "/extra",
        message: "campo no permitido",
      });
  });

  it("rechaza runtime desconocido", () => {
    const r = validateSchema(
      "forja",
      manifest({ runtimes: ["cursor" as never] }),
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0]?.path).toBe("/runtimes/0");
  });

  it("rechaza ids de rol que no son kebab-case", () => {
    const r = validateSchema(
      "forja",
      withRole(specialist("Physics_Dev", ["src/x/**"])),
    );
    expect(r.ok).toBe(false);
  });
});

describe("reglas de permisos de escritura", () => {
  it.each([
    ["**"],
    ["*"],
    ["/**"],
    ["./**"],
    [".git/**"],
    ["**/.git/hooks/*"],
    ["../otro/**"],
    ["forja.json"],
    [".forja/**"],
  ])("rechaza %s en un especialista", (pattern) => {
    const r = validateManifest(withRole(specialist("api-dev", [pattern])));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0]?.path).toMatch(/\/permissions\/write\/0$/);
  });

  it("permite al orquestador escribir forja.json y .forja/", () => {
    const r = validateManifest(
      withRole({
        id: "orchestrator",
        kind: "core",
        description: "orquesta",
        permissions: {
          write: ["forja.json", ".forja/**", "TASKS.md"],
          bash: [],
        },
      }),
    );
    expect(r.ok).toBe(true);
  });
});

describe("reglas de permisos de bash", () => {
  it.each([
    ["*"],
    ["git commit -m x"],
    ["git push"],
    ["git -C . push origin main"],
    ["git push *"],
    ["npm publish"],
    ["docker push img"],
    ["vercel deploy --prod"],
    ["kubectl apply -f k8s/"],
    ["terraform apply"],
    ["rm -rf dist"],
  ])("rechaza %s", (command) => {
    const r = validateManifest(
      withRole(specialist("api-dev", ["src/api/**"], [command])),
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0]?.message).toMatch(/^comando prohibido/);
  });

  it.each([
    ["npm test"],
    ["npm run build"],
    ["git diff --check"],
    ["git status"],
  ])("permite %s", (command) => {
    const r = validateManifest(
      withRole(specialist("api-dev", ["src/api/**"], [command])),
    );
    expect(r.ok).toBe(true);
  });
});

describe("roles", () => {
  it("rechaza ids duplicados", () => {
    const r = validateManifest(
      withRole(specialist("physics-dev", ["src/otro/**"])),
    );
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(r.issues.some((i) => i.message.startsWith("id duplicado"))).toBe(
        true,
      );
  });

  it("rechaza un especialista con id reservado del núcleo", () => {
    const r = validateManifest(
      withRole(specialist("qa-reviewer", ["src/qa/**"])),
    );
    expect(r.ok).toBe(false);
  });

  it("rechaza kind core con id que no es del núcleo", () => {
    const r = validateManifest(
      withRole({ ...specialist("api-dev", ["src/api/**"]), kind: "core" }),
    );
    expect(r.ok).toBe(false);
  });

  it("un rol del núcleo solo puede restringir sus permisos", () => {
    const defaults: CoreDefaults = {
      "requirement-analyst": { write: ["docs/specs/*/SPEC.md"], bash: [] },
      architect: { write: ["docs/specs/*/PLAN.md"], bash: [] },
    };
    expect(validateManifest(manifest(), defaults).ok).toBe(true);
    const m = manifest();
    (m.roles[1] as ForjaManifest["roles"][number]).permissions.write.push(
      "src/**",
    );
    const r = validateManifest(m, defaults);
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(r.issues[0]?.message).toMatch(/solo se pueden restringir/);
  });

  it("detecta dos escritores sobre la misma zona (principio 4)", () => {
    const r = validateManifest(
      withRole(specialist("level-dev", ["src/**/*.ts"])),
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0]?.message).toMatch(/comparte escritura/);
  });
});

describe("patternsOverlap", () => {
  it.each([
    ["src/physics/**", "src/physics/body.ts", true],
    ["src/**", "src/levels/a.ts", true],
    ["src/**/*.ts", "src/physics/**", true],
    ["**/*.md", "docs/specs/*/SPEC.md", true],
    ["docs/specs/*/SPEC.md", "docs/specs/*/PLAN.md", false],
    ["src/physics/**", "src/levels/**", false],
    ["src/physics/**", "test/physics/**", false],
    ["src/a.ts", "src/b.ts", false],
    ["./src/a.ts", "src/a.ts", true],
  ])("%s ↔ %s → %s", (a, b, expected) => {
    expect(patternsOverlap(a, b)).toBe(expected);
    expect(patternsOverlap(b, a)).toBe(expected);
  });
});

describe("esquemas answers y diagnostico", () => {
  it("acepta answers mínimo válido", () => {
    const r = validateSchema("answers", {
      answersVersion: 1,
      runtime: "claude-code",
      mode: "adopt",
      domain: "juego",
    });
    expect(r.ok).toBe(true);
  });

  it('answers acepta comando null ("ninguno")', () => {
    const r = validateSchema("answers", {
      answersVersion: 1,
      runtime: "claude-code",
      mode: "init",
      domain: "api",
      commands: { lint: null },
    });
    expect(r.ok).toBe(true);
  });

  it("diagnostico no admite valores de secretos", () => {
    const base = {
      diagnosticoVersion: 1,
      forjaVersion: "0.0.0",
      treeHash: "a".repeat(64),
      stack: { languages: [], frameworks: [], monorepo: false },
      commands: {},
      ci: [],
      git: { isRepo: true },
      agentConfig: [],
      docs: [],
      secrets: [{ file: ".env", line: 1, kind: "api-key" }],
    };
    expect(validateSchema("diagnostico", base).ok).toBe(true);
    const leak = {
      ...base,
      secrets: [{ file: ".env", line: 1, kind: "api-key", value: "sk-x" }],
    };
    expect(validateSchema("diagnostico", leak).ok).toBe(false);
  });
});
