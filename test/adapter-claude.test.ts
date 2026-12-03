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
    framework: { version: "0.1.0", language: "en" },
    project: { name: "shop", domain: "online coffee shop" },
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
        description: "Order endpoints and logic",
        permissions: { write: ["src/api/**"], bash: ["npm test"] },
      },
      {
        id: "copy-writer",
        kind: "specialist" as const,
        description: "Interface copy",
        permissions: { write: ["src/i18n/**"], bash: [] },
      },
    ],
    qaChecklists: ["shop-qa"],
    runtimes: ["claude-code"],
    ...overrides,
  };
}

const extras = {
  today: "2026-12-02",
  criticalRules: ["Never store card data"],
};
const files = await generateClaudeCode(manifest(), extras);
const byPath = new Map(files.map((f) => [f.path, f]));
const get = (p: string) => {
  const f = byPath.get(p);
  if (!f) throw new Error(`missing ${p}`);
  return f;
};

describe("Claude Code adapter (T-13)", () => {
  it("generates the expected tree with its integration type", () => {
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
        ".claude/skills/shop-qa/SKILL.md": "seed",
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

  it("CLAUDE.md imports AGENTS.md on the first line and defines the orchestrator", () => {
    const c = get("CLAUDE.md").content;
    expect(c.split("\n")[0]).toBe("@AGENTS.md");
    expect(c).toContain("This session is the orchestrator");
    expect(parseDocument(c).issues).toEqual([]);
  });

  it("subagents: minimal tools, no Agent, model inherit", () => {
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

  it("review skills run in the qa-reviewer subagent", () => {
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
    expect(spec["argument-hint"]).toBe("<request in natural language>");
    expect(get(".claude/skills/spec/SKILL.md").content).toContain("$ARGUMENTS");
  });

  it("/docs only with Context7", async () => {
    expect(byPath.has(".claude/skills/docs/SKILL.md")).toBe(false);
    const withC7 = await generateClaudeCode(
      manifest({ tools: { optional: ["context7"] } }),
      extras,
    );
    expect(withC7.some((f) => f.path === ".claude/skills/docs/SKILL.md")).toBe(
      true,
    );
  });

  it("generated forja.json is the manifest", () => {
    expect(JSON.parse(get("forja.json").content)).toEqual(manifest());
  });

  it("is deterministic", async () => {
    expect(await generateClaudeCode(manifest(), extras)).toEqual(files);
  });

  it("rejects a manifest that widens core permissions", async () => {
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

  it("commit in ask, push and deploy in deny", () => {
    expect(s.permissions?.ask).toEqual(["Bash(git commit *)"]);
    expect(s.permissions?.deny).toContain("Bash(git push *)");
    expect(s.permissions?.deny).toContain("Bash(npm publish *)");
    expect(s.permissions?.allow).not.toContain("Bash(git commit *)");
  });

  it("allow with project commands, read-only git, Gate 2 and role shell", () => {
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

  it("registers forja-guard in PreToolUse for writes and Bash", () => {
    expect(s.hooks?.PreToolUse).toEqual([
      {
        matcher: "Edit|Write|MultiEdit|NotebookEdit|Bash",
        hooks: [
          {
            type: "command",
            command:
              // biome-ignore lint/suspicious/noTemplateCurlyInString: intentional literal
              'node "${CLAUDE_PROJECT_DIR}/.claude/hooks/forja-guard.mjs"',
          },
        ],
      },
    ]);
  });

  it("merge: keeps the user's settings and is idempotent", () => {
    const user = {
      model: "opus",
      permissions: { allow: ["Bash(make dev)"], defaultMode: "acceptEdits" },
      hooks: {
        PreToolUse: [
          {
            matcher: "Bash",
            hooks: [{ type: "command", command: "./my-hook.sh" }],
          },
        ],
      },
    };
    const once = mergeClaudeSettings(user, s);
    expect(once.model).toBe("opus");
    expect(once.permissions?.defaultMode).toBe("acceptEdits");
    expect(once.permissions?.allow?.[0]).toBe("Bash(make dev)");
    expect(once.hooks?.PreToolUse?.[0]?.hooks[0]?.command).toBe("./my-hook.sh");
    expect(once.hooks?.PreToolUse).toHaveLength(2);
    expect(mergeClaudeSettings(once, s)).toEqual(once);
  });
});
