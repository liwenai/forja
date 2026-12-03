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
    framework: { version: "0.1.0", language: "en" },
    project: { name: "my-project", domain: "platform game" },
    stack: { languages: ["typescript"], packageManager: "npm" },
    commands: { test: "npm test", build: "npm run build" },
    roles: [
      {
        id: "requirement-analyst",
        kind: "core",
        description: "Writes the spec",
        permissions: { write: ["docs/specs/*/SPEC.md"], bash: [] },
      },
      {
        id: "architect",
        kind: "core",
        description: "Writes the plan",
        permissions: { write: ["docs/specs/*/PLAN.md"], bash: [] },
      },
      {
        id: "physics-dev",
        kind: "specialist",
        description: "Physics",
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

describe("forja.json schema", () => {
  it("accepts a valid manifest", () => {
    expect(validateManifest(manifest()).ok).toBe(true);
  });

  it("reports a required field with its path", () => {
    const { runtimes: _omit, ...rest } = manifest();
    const r = validateSchema("forja", rest);
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(r.issues).toContainEqual({
        path: "/runtimes",
        message: "required field",
      });
  });

  it("rejects unknown fields", () => {
    const r = validateSchema("forja", { ...manifest(), extra: true });
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(r.issues).toContainEqual({
        path: "/extra",
        message: "field not allowed",
      });
  });

  it("rejects an unknown runtime", () => {
    const r = validateSchema(
      "forja",
      manifest({ runtimes: ["cursor" as never] }),
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0]?.path).toBe("/runtimes/0");
  });

  it("rejects role ids that are not kebab-case", () => {
    const r = validateSchema(
      "forja",
      withRole(specialist("Physics_Dev", ["src/x/**"])),
    );
    expect(r.ok).toBe(false);
  });
});

describe("write permission rules", () => {
  it.each([
    ["**"],
    ["*"],
    ["/**"],
    ["./**"],
    [".git/**"],
    ["**/.git/hooks/*"],
    ["../other/**"],
    ["forja.json"],
    [".forja/**"],
  ])("rejects %s in a specialist", (pattern) => {
    const r = validateManifest(withRole(specialist("api-dev", [pattern])));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0]?.path).toMatch(/\/permissions\/write\/0$/);
  });

  it("allows the orchestrator to write forja.json and .forja/", () => {
    const r = validateManifest(
      withRole({
        id: "orchestrator",
        kind: "core",
        description: "orchestrates",
        permissions: {
          write: ["forja.json", ".forja/**", "TASKS.md"],
          bash: [],
        },
      }),
    );
    expect(r.ok).toBe(true);
  });
});

describe("bash permission rules", () => {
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
  ])("rejects %s", (command) => {
    const r = validateManifest(
      withRole(specialist("api-dev", ["src/api/**"], [command])),
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0]?.message).toMatch(/^forbidden command/);
  });

  it.each([
    ["npm test"],
    ["npm run build"],
    ["git diff --check"],
    ["git status"],
  ])("allows %s", (command) => {
    const r = validateManifest(
      withRole(specialist("api-dev", ["src/api/**"], [command])),
    );
    expect(r.ok).toBe(true);
  });
});

describe("roles", () => {
  it("rejects duplicate ids", () => {
    const r = validateManifest(
      withRole(specialist("physics-dev", ["src/other/**"])),
    );
    expect(r.ok).toBe(false);
    if (!r.ok)
      expect(r.issues.some((i) => i.message.startsWith("duplicate id"))).toBe(
        true,
      );
  });

  it("rejects a specialist with a reserved core id", () => {
    const r = validateManifest(
      withRole(specialist("qa-reviewer", ["src/qa/**"])),
    );
    expect(r.ok).toBe(false);
  });

  it("rejects kind core with an id that is not a core role", () => {
    const r = validateManifest(
      withRole({ ...specialist("api-dev", ["src/api/**"]), kind: "core" }),
    );
    expect(r.ok).toBe(false);
  });

  it("a core role can only restrict its permissions", () => {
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
    if (!r.ok) expect(r.issues[0]?.message).toMatch(/can only be restricted/);
  });

  it("detects two writers on the same area (principle 4)", () => {
    const r = validateManifest(
      withRole(specialist("level-dev", ["src/**/*.ts"])),
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0]?.message).toMatch(/shares write access/);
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

describe("answers and diagnosis schemas", () => {
  it("accepts minimal valid answers", () => {
    const r = validateSchema("answers", {
      answersVersion: 1,
      runtime: "claude-code",
      mode: "adopt",
      domain: "game",
    });
    expect(r.ok).toBe(true);
  });

  it('answers accepts a null command ("none")', () => {
    const r = validateSchema("answers", {
      answersVersion: 1,
      runtime: "claude-code",
      mode: "init",
      domain: "api",
      commands: { lint: null },
    });
    expect(r.ok).toBe(true);
  });

  it("diagnosis does not allow secret values", () => {
    const base = {
      diagnosisVersion: 1,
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
    expect(validateSchema("diagnosis", base).ok).toBe(true);
    const leak = {
      ...base,
      secrets: [{ file: ".env", line: 1, kind: "api-key", value: "sk-x" }],
    };
    expect(validateSchema("diagnosis", leak).ok).toBe(false);
  });
});
