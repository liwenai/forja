import { describe, expect, it } from "vitest";
import {
  GenerationError,
  generateClaudeCode,
} from "../src/adapters/claude-code.js";
import {
  buildClaudeSettings,
  mergeClaudeSettings,
} from "../src/adapters/claude-settings.js";
import type { ForjaManifest } from "../src/core/manifest.js";
import { coreRoleDefaults, parseNeutral } from "../src/core-content/index.js";
import { parseDocument } from "../src/merge/blocks.js";

const commands = {
  test: "npm test",
  build: "npm run build",
  audit: "npm audit --audit-level=high",
};

function manifest(overrides: Partial<ForjaManifest> = {}): ForjaManifest {
  return {
    framework: { version: "0.1.0", language: "es" },
    project: { name: "tienda", domain: "tienda en línea de café" },
    stack: { languages: ["typescript"], packageManager: "npm" },
    commands,
    roles: [
      ...Object.entries(coreRoleDefaults(commands)).map(
        ([id, permissions]) => ({
          id,
          kind: "core" as const,
          description: id,
          permissions,
        }),
      ),
      {
        id: "api-dev",
        kind: "specialist" as const,
        description: "Endpoints y lógica de pedidos",
        permissions: { write: ["src/api/**"], bash: ["npm test"] },
      },
      {
        id: "copy-writer",
        kind: "specialist" as const,
        description: "Textos de la interfaz",
        permissions: { write: ["src/i18n/**"], bash: [] },
      },
    ],
    qaChecklists: ["tienda-qa"],
    runtimes: ["claude-code"],
    ...overrides,
  };
}

const extras = {
  today: "2026-12-02",
  criticalRules: ["Nunca guardar datos de tarjeta"],
};
const files = await generateClaudeCode(manifest(), extras);
const byPath = new Map(files.map((f) => [f.path, f]));
const get = (p: string) => {
  const f = byPath.get(p);
  if (!f) throw new Error(`falta ${p}`);
  return f;
};

describe("adaptador Claude Code (T-13)", () => {
  it("genera el árbol esperado con su tipo de integración", () => {
    expect(Object.fromEntries(files.map((f) => [f.path, f.ownership]))).toEqual(
      {
        ".claude/agents/api-dev.md": "seed",
        ".claude/agents/architect.md": "owned",
        ".claude/agents/copy-writer.md": "seed",
        ".claude/agents/qa-reviewer.md": "owned",
        ".claude/agents/requirement-analyst.md": "owned",
        ".claude/agents/security-auditor.md": "owned",
        ".claude/hooks/forja-guard.mjs": "owned",
        ".claude/settings.json": "settings",
        ".claude/skills/check/SKILL.md": "owned",
        ".claude/skills/feature/SKILL.md": "owned",
        ".claude/skills/feature-development/SKILL.md": "owned",
        ".claude/skills/feature-development/assets/plan-template.md": "owned",
        ".claude/skills/feature-development/assets/spec-template.md": "owned",
        ".claude/skills/feature-development/assets/tasks-template.md": "owned",
        ".claude/skills/feature-development/assets/verification-template.md":
          "owned",
        ".claude/skills/qa/SKILL.md": "owned",
        ".claude/skills/review-diff/SKILL.md": "owned",
        ".claude/skills/spec/SKILL.md": "owned",
        ".claude/skills/tienda-qa/SKILL.md": "seed",
        ".forja/bin/check-security.mjs": "owned",
        "AGENTS.md": "markers",
        "CLAUDE.md": "markers",
        "SPEC.md": "seed",
        "TASKS.md": "seed",
        "docs/framework/delegation.md": "markers",
        "docs/framework/release-gate.md": "markers",
        "docs/framework/tools.md": "markers",
        "docs/specs/README.md": "markers",
        "forja.json": "owned",
      },
    );
  });

  it("CLAUDE.md importa AGENTS.md en la primera línea y define al orquestador", () => {
    const c = get("CLAUDE.md").content;
    expect(c.split("\n")[0]).toBe("@AGENTS.md");
    expect(c).toContain("Esta sesión es el orquestador");
    expect(parseDocument(c).issues).toEqual([]);
  });

  it("subagentes: tools mínimos, sin Agent, model inherit", () => {
    const tools = (p: string) => parseNeutral(get(p).content).frontmatter.tools;
    expect(tools(".claude/agents/qa-reviewer.md")).toBe("Read, Glob, Grep");
    expect(tools(".claude/agents/requirement-analyst.md")).toBe(
      "Read, Glob, Grep, Edit, Write",
    );
    expect(tools(".claude/agents/security-auditor.md")).toBe(
      "Read, Glob, Grep, Bash",
    );
    expect(tools(".claude/agents/api-dev.md")).toBe(
      "Read, Glob, Grep, Edit, Write, Bash",
    );
    expect(tools(".claude/agents/copy-writer.md")).toBe(
      "Read, Glob, Grep, Edit, Write",
    );
    for (const f of files.filter((x) => x.path.startsWith(".claude/agents/"))) {
      const fm = parseNeutral(f.content).frontmatter;
      expect(fm.tools).not.toMatch(/\bAgent\b/);
      expect(fm.model).toBe("inherit");
      expect(fm.name).toBe(f.path.slice(".claude/agents/".length, -3));
      expect(typeof fm.description).toBe("string");
    }
  });

  it("skills de revisión corren en el subagente qa-reviewer", () => {
    for (const id of ["qa", "check", "review-diff"]) {
      const fm = parseNeutral(
        get(`.claude/skills/${id}/SKILL.md`).content,
      ).frontmatter;
      expect(fm.context).toBe("fork");
      expect(fm.agent).toBe("qa-reviewer");
    }
    const spec = parseNeutral(
      get(".claude/skills/spec/SKILL.md").content,
    ).frontmatter;
    expect(spec.context).toBeUndefined();
    expect(spec["argument-hint"]).toBe("<requerimiento en lenguaje natural>");
    expect(get(".claude/skills/spec/SKILL.md").content).toContain("$ARGUMENTS");
  });

  it("/docs solo con Context7", async () => {
    expect(byPath.has(".claude/skills/docs/SKILL.md")).toBe(false);
    const withC7 = await generateClaudeCode(
      manifest({ tools: { optional: ["context7"] } }),
      extras,
    );
    expect(withC7.some((f) => f.path === ".claude/skills/docs/SKILL.md")).toBe(
      true,
    );
  });

  it("forja.json generado es el manifiesto", () => {
    expect(JSON.parse(get("forja.json").content)).toEqual(manifest());
  });

  it("es determinista", async () => {
    expect(await generateClaudeCode(manifest(), extras)).toEqual(files);
  });

  it("rechaza un manifiesto que amplía permisos del núcleo", async () => {
    const m = manifest();
    const qa = m.roles.find((r) => r.id === "qa-reviewer");
    qa?.permissions.write.push("src/**");
    await expect(generateClaudeCode(m, extras)).rejects.toThrow(
      GenerationError,
    );
  });
});

describe("settings.json (T-14)", () => {
  const s = buildClaudeSettings(manifest());

  it("commit en ask, push y deploy en deny", () => {
    expect(s.permissions?.ask).toEqual(["Bash(git commit *)"]);
    expect(s.permissions?.deny).toContain("Bash(git push *)");
    expect(s.permissions?.deny).toContain("Bash(npm publish *)");
    expect(s.permissions?.allow).not.toContain("Bash(git commit *)");
  });

  it("allow con comandos del proyecto, git de lectura, Puerta 2 y shell de roles", () => {
    expect(s.permissions?.allow).toEqual(
      expect.arrayContaining([
        "Bash(npm test)",
        "Bash(npm test *)",
        "Bash(npm run build)",
        "Bash(npm audit --audit-level=high)",
        "Bash(git diff *)",
        "Bash(node .forja/bin/check-security.mjs)",
      ]),
    );
    expect(new Set(s.permissions?.allow).size).toBe(
      s.permissions?.allow?.length,
    );
  });

  it("registra forja-guard en PreToolUse para escrituras y Bash", () => {
    expect(s.hooks?.PreToolUse).toEqual([
      {
        matcher: "Edit|Write|MultiEdit|NotebookEdit|Bash",
        hooks: [
          {
            type: "command",
            command:
              // biome-ignore lint/suspicious/noTemplateCurlyInString: literal intencional
              'node "${CLAUDE_PROJECT_DIR}/.claude/hooks/forja-guard.mjs"',
          },
        ],
      },
    ]);
  });

  it("fusión: conserva lo del usuario y es idempotente", () => {
    const user = {
      model: "opus",
      permissions: { allow: ["Bash(make dev)"], defaultMode: "acceptEdits" },
      hooks: {
        PreToolUse: [
          {
            matcher: "Bash",
            hooks: [{ type: "command", command: "./mi-hook.sh" }],
          },
        ],
      },
    };
    const once = mergeClaudeSettings(user, s);
    expect(once.model).toBe("opus");
    expect(once.permissions?.defaultMode).toBe("acceptEdits");
    expect(once.permissions?.allow?.[0]).toBe("Bash(make dev)");
    expect(once.hooks?.PreToolUse?.[0]?.hooks[0]?.command).toBe("./mi-hook.sh");
    expect(once.hooks?.PreToolUse).toHaveLength(2);
    expect(mergeClaudeSettings(once, s)).toEqual(once);
  });
});
