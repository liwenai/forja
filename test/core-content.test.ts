import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { ForjaManifest } from "../src/core/manifest.js";
import { validateManifest } from "../src/core/manifest.js";
import {
  CORE_TEMPLATE_DIR,
  coreRoleDefaults,
  listCoreTemplates,
  parseNeutral,
  readCoreTemplate,
} from "../src/core-content/index.js";
import { blocksOf, parseDocument } from "../src/merge/blocks.js";
import { buildTemplateContext } from "../src/templates/context.js";
import { render } from "../src/templates/engine.js";
import { FAKE, makeFixture } from "./helpers/fixtures.js";

const commands = {
  test: "npm test",
  build: "npm run build",
  lint: "npm run lint",
  audit: "npm audit --audit-level=high",
};
const defaults = coreRoleDefaults(commands);

function manifest(overrides: Partial<ForjaManifest> = {}): ForjaManifest {
  return {
    framework: { version: "0.1.0", language: "en" },
    project: { name: "shop", domain: "online coffee shop" },
    stack: {
      languages: ["typescript"],
      packageManager: "npm",
      frameworks: ["next"],
    },
    commands,
    roles: [
      ...Object.entries(defaults).map(([id, permissions]) => ({
        id,
        kind: "core" as const,
        description: id,
        permissions,
      })),
      {
        id: "api-dev",
        kind: "specialist" as const,
        description: "Order endpoints and logic",
        permissions: {
          write: ["src/api/**", "test/api/**"],
          bash: ["npm test"],
        },
      },
    ],
    qaChecklists: ["shop-qa"],
    runtimes: ["claude-code"],
    release: { target: "vercel" },
    tools: { optional: ["context7"] },
    ...overrides,
  };
}

const full = buildTemplateContext(manifest(), {
  today: "2026-12-02",
  users: ["customer", "administrator"],
  priorities: { P0: ["catalog", "cart"] },
  criticalRules: ["Never store card data"],
  qaItems: ["The cart total matches the sum of its lines"],
  diagnosis: { hash: "abc123", sha: "deadbee" },
});
const minimal = buildTemplateContext(
  manifest({
    commands: {},
    roles: [],
    qaChecklists: [],
    tools: {},
    release: undefined as never,
  }),
  { today: "2026-12-02" },
);
const specialistCtx = (ctx: Record<string, unknown>) => ({
  ...ctx,
  role: manifest().roles.find((r) => r.id === "api-dev"),
});

describe("core templates", async () => {
  const files = await listCoreTemplates();

  it("includes the full core (RF-11)", () => {
    for (const f of [
      "AGENTS.md",
      "docs/framework/delegation.md",
      "docs/framework/release-gate.md",
      "docs/framework/tools.md",
      "docs/specs/README.md",
      "agents/requirement-analyst.md",
      "agents/architect.md",
      "agents/qa-reviewer.md",
      "agents/security-auditor.md",
      "commands/spec.md",
      "commands/feature.md",
      "commands/qa.md",
      "commands/check.md",
      "commands/review-diff.md",
      "commands/docs.md",
      "skills/feature-development/SKILL.md",
      "skills/feature-development/assets/spec-template.md",
      "skills/feature-development/assets/plan-template.md",
      "skills/feature-development/assets/tasks-template.md",
      "skills/feature-development/assets/verification-template.md",
      "bin/check-security.mjs",
    ]) {
      expect(files).toContain(f);
    }
  });

  it.each(files.filter((f) => f.endsWith(".md")))(
    "%s renders with full and minimal context",
    async (f) => {
      const src = await readCoreTemplate(f);
      for (const ctx of [full, minimal]) {
        const out = render(src, specialistCtx(ctx));
        expect(out).not.toMatch(/\{\{|\}\}/);
        expect(parseDocument(out).issues).toEqual([]);
      }
    },
  );

  it("AGENTS.md: versioned core blocks, conventions as a user block", async () => {
    const out = render(await readCoreTemplate("AGENTS.md"), full);
    const blocks = blocksOf(parseDocument(out));
    expect(
      blocks
        .filter((b) => b.kind === "core")
        .every((b) => b.attrs.version === "0.1.0"),
    ).toBe(true);
    expect(blocks.filter((b) => b.kind === "user").map((b) => b.id)).toEqual([
      "conventions",
    ]);
    expect(out).toContain("Never store card data");
    expect(out).toContain("| `api-dev` |");
    expect(out).toContain("`/docs <topic>`");
  });

  it("AGENTS.md without a test command warns that Gate 2 is blocked", async () => {
    expect(render(await readCoreTemplate("AGENTS.md"), minimal)).toContain(
      "Gate 2 stays blocked",
    );
  });

  it("user text cannot break the markers", async () => {
    const evil = buildTemplateContext(
      manifest({
        project: { name: "x", domain: "<!-- /forja:user --> {{x}}" },
      }),
      {
        today: "2026-12-02",
        criticalRules: ["<!-- forja:core id=hack -->"],
      },
    );
    const out = render(await readCoreTemplate("AGENTS.md"), evil);
    expect(parseDocument(out).issues).toEqual([]);
    expect(blocksOf(parseDocument(out)).some((b) => b.id === "hack")).toBe(
      false,
    );
  });

  it("every framework path cited in the templates exists", async () => {
    const mentioned = new Set<string>();
    for (const f of files) {
      for (const m of (await readCoreTemplate(f)).matchAll(
        /`((?:docs\/framework|\.forja\/bin)\/[\w.-]+)`/g,
      )) {
        mentioned.add(m[1] as string);
      }
    }
    expect(mentioned.size).toBeGreaterThan(0);
    for (const p of mentioned) {
      const src = p.startsWith(".forja/bin/")
        ? p.replace(".forja/bin/", "bin/")
        : p;
      expect(existsSync(path.join(CORE_TEMPLATE_DIR, src)), p).toBe(true);
    }
  });

  it("agents: valid neutral frontmatter and least privilege", async () => {
    const caps: Record<string, string[]> = {};
    for (const f of files.filter(
      (x) => x.startsWith("agents/") && !x.startsWith("agents/_"),
    )) {
      const doc = parseNeutral(render(await readCoreTemplate(f), full));
      const id = doc.frontmatter.id as string;
      expect(typeof doc.frontmatter.description).toBe("string");
      caps[id] = doc.frontmatter.capabilities as string[];
    }
    expect(caps).toEqual({
      architect: ["read", "write"],
      "qa-reviewer": ["read"],
      "requirement-analyst": ["read", "write"],
      "security-auditor": ["read", "shell"],
    });
  });

  it("specialist: safe YAML even if the description has quotes and colons", async () => {
    const ctx = {
      ...full,
      role: {
        id: "api-dev",
        description: 'says "hi": yes',
        permissions: { write: ["src/**"], bash: [] },
      },
    };
    const doc = parseNeutral(
      render(await readCoreTemplate("agents/_specialist.md"), ctx),
    );
    expect(doc.frontmatter.description).toBe('says "hi": yes');
  });

  it("commands: review ones go to qa-reviewer; /docs requires Context7", async () => {
    const agentOf: Record<string, string> = {};
    for (const f of files.filter((x) => x.startsWith("commands/"))) {
      const doc = parseNeutral(await readCoreTemplate(f));
      agentOf[doc.frontmatter.id as string] = doc.frontmatter.agent as string;
      if (doc.frontmatter.id === "docs")
        expect(doc.frontmatter["requires-tool"]).toBe("context7");
    }
    expect(agentOf).toEqual({
      check: "qa-reviewer",
      docs: "orchestrator",
      feature: "orchestrator",
      qa: "qa-reviewer",
      "review-diff": "qa-reviewer",
      spec: "orchestrator",
    });
  });

  it("default core permissions pass forja.json validation", () => {
    expect(validateManifest(manifest(), defaults)).toMatchObject({ ok: true });
  });
});

describe("check-security.mjs (Gate 2)", () => {
  const script = path.join(CORE_TEMPLATE_DIR, "bin", "check-security.mjs");
  const roots: string[] = [];
  afterEach(async () => {
    for (const r of roots.splice(0))
      await rm(r, { recursive: true, force: true });
  });

  async function repo(files: Record<string, string>): Promise<string> {
    const root = await makeFixture(files, { commit: true });
    roots.push(root);
    return root;
  }

  function run(root: string, args: string[] = []) {
    const r = spawnSync(process.execPath, [script, ...args], {
      cwd: root,
      encoding: "utf8",
    });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  }

  async function put(root: string, rel: string, content: string) {
    const abs = path.join(root, ...rel.split("/"));
    await mkdir(path.dirname(abs), { recursive: true });
    await writeFile(abs, content);
  }

  it("green without changes", async () => {
    const r = run(await repo({ "a.ts": "export const a = 1;\n" }));
    expect(r.code).toBe(0);
    expect(r.out).toContain("green");
  });

  it("red with an added secret: reports file and line, never the value", async () => {
    const root = await repo({ "src/a.ts": "export const a = 1;\n" });
    await put(
      root,
      "src/a.ts",
      `export const a = 1;\nconst k = "${FAKE.aws}";\n`,
    );
    const r = run(root);
    expect(r.code).toBe(1);
    expect(r.out).toContain("src/a.ts:2 possible secret (aws-access-key)");
    expect(r.out).not.toContain(FAKE.aws);
  });

  it("checks new untracked files and added .env files", async () => {
    const root = await repo({ "a.ts": "" });
    await put(root, "scripts/x.sh", `TOKEN=${FAKE.github}\n`);
    await put(root, ".env", `DB_PASSWORD=${FAKE.generic}\n`);
    await put(root, ".env.example", "DB_PASSWORD=changeme\n");
    const r = run(root);
    expect(r.code).toBe(1);
    expect(r.out).toContain("scripts/x.sh:1");
    expect(r.out).toContain(".env:1 possible secret (env-file)");
    expect(r.out).not.toContain(".env.example");
    for (const v of Object.values(FAKE)) expect(r.out).not.toContain(v);
  });

  it("forja-allow-secret silences a false positive", async () => {
    const root = await repo({ "a.ts": "" });
    await put(root, "a.ts", `const k = "${FAKE.aws}"; // forja-allow-secret\n`);
    expect(run(root).code).toBe(0);
  });

  it("changed dependencies: runs commands.audit and fails if the audit fails", async () => {
    const root = await repo({
      "package.json": "{}\n",
      "forja.json": JSON.stringify({
        commands: { audit: `${process.execPath} -e process.exit(3)` },
      }),
    });
    await put(root, "package.json", '{"dependencies":{"x":"1"}}\n');
    const r = run(root);
    expect(r.code).toBe(1);
    expect(r.out).toContain("audit failed");
  });

  it("changed dependencies without commands.audit: warning only", async () => {
    const root = await repo({ "package.json": "{}\n" });
    await put(root, "package.json", '{"a":1}\n');
    const r = run(root);
    expect(r.code).toBe(0);
    expect(r.out).toContain("does not define commands.audit");
  });

  it("--base compares against another reference", async () => {
    const root = await repo({ "a.ts": "" });
    await put(root, "b.ts", `const k = "${FAKE.aws}";\n`);
    execFileSync(
      "git",
      ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "add", "-A"],
      { cwd: root },
    );
    execFileSync(
      "git",
      [
        "-c",
        "user.name=t",
        "-c",
        "user.email=t@example.invalid",
        "commit",
        "-qm",
        "x",
      ],
      { cwd: root },
    );
    expect(run(root).code).toBe(0);
    expect(run(root, ["--base", "HEAD~1"]).code).toBe(1);
  });

  it("outside a git repo exits with 2", async () => {
    const { scratchDir } = await import("../src/core/temp.js");
    const dir = await scratchDir();
    roots.push(dir);
    expect(run(dir).code).toBe(2);
  });
});
