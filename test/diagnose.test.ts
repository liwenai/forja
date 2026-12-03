import { statSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { hashTree } from "../src/core/tree-hash.js";
import { diagnose } from "../src/diagnose/index.js";
import {
  FAKE,
  FIXTURES,
  type FileMap,
  makeFixture,
  secretFixture,
} from "./helpers/fixtures.js";

const created: string[] = [];
afterEach(async () => {
  for (const d of created.splice(0))
    await rm(d, { recursive: true, force: true });
});

async function fx(
  files: FileMap,
  opts: { git?: boolean; commit?: boolean } = {},
): Promise<string> {
  const root = await makeFixture(files, opts);
  created.push(root);
  return root;
}

describe("T-05 stack", () => {
  it("node-simple: TypeScript, npm, phaser and vite", async () => {
    const d = await diagnose(await fx(FIXTURES["node-simple"]));
    expect(d.stack).toEqual({
      languages: ["typescript"],
      packageManager: "npm",
      frameworks: ["phaser", "vite"],
      monorepo: false,
    });
  });

  it("python-simple: Python, uv and fastapi", async () => {
    const d = await diagnose(await fx(FIXTURES["python-simple"]));
    expect(d.stack.languages).toEqual(["python"]);
    expect(d.stack.packageManager).toBe("uv");
    expect(d.stack.frameworks).toEqual(["fastapi"]);
  });

  it("monorepo: workspaces and pnpm", async () => {
    const d = await diagnose(await fx(FIXTURES.monorepo));
    expect(d.stack.monorepo).toBe(true);
    expect(d.stack.packageManager).toBe("pnpm");
  });

  it("empty: no languages or package manager", async () => {
    const d = await diagnose(await fx(FIXTURES.empty));
    expect(d.stack).toEqual({ languages: [], frameworks: [], monorepo: false });
  });
});

describe("T-06 commands, CI and release", () => {
  it("node-simple: package.json scripts with high confidence", async () => {
    const d = await diagnose(await fx(FIXTURES["node-simple"]));
    expect(d.commands).toEqual({
      test: {
        command: "npm test",
        source: "package.json#scripts.test",
        confidence: "high",
      },
      build: {
        command: "npm run build",
        source: "package.json#scripts.build",
        confidence: "high",
      },
      lint: {
        command: "npm run lint",
        source: "package.json#scripts.lint",
        confidence: "high",
      },
    });
    expect(d.ci).toEqual([
      { provider: "github-actions", file: ".github/workflows/deploy.yml" },
    ]);
    expect(d.releaseHints).toEqual(["github-pages"]);
  });

  it("ignores npm's default test script and uses the Makefile", async () => {
    const d = await diagnose(await fx(FIXTURES["with-agents-md"]));
    expect(d.commands.test).toBeUndefined();
    expect(d.commands.build?.command).toBe("make build");
    expect(d.commands.lint?.command).toBe("make lint");
  });

  it("python-simple: pytest and ruff", async () => {
    const d = await diagnose(await fx(FIXTURES["python-simple"]));
    expect(d.commands.test).toMatchObject({
      command: "pytest",
      confidence: "high",
    });
    expect(d.commands.lint?.command).toBe("ruff check .");
  });

  it("monorepo: uses the detected package manager", async () => {
    const d = await diagnose(await fx(FIXTURES.monorepo));
    expect(d.commands.build?.command).toBe("pnpm run build");
  });
});

describe("T-07 git, agents and docs", () => {
  it("without git: isRepo false", async () => {
    const d = await diagnose(await fx(FIXTURES["node-simple"]));
    expect(d.git).toEqual({ isRepo: false });
  });

  it("with git: branch and uncommitted files", async () => {
    const root = await fx(FIXTURES["node-simple"], { commit: true });
    const { writeFile } = await import("node:fs/promises");
    await writeFile(path.join(root, "src", "main.ts"), "export const x = 2;\n");
    await writeFile(path.join(root, "new.ts"), "");
    const d = await diagnose(root);
    expect(d.git).toEqual({
      isRepo: true,
      branch: "main",
      dirty: ["new.ts", "src/main.ts"],
    });
  });

  it("detects CLAUDE.md, .claude/, nested AGENTS.md and OpenCode", async () => {
    const d = await diagnose(await fx(FIXTURES["with-claude-md"]));
    expect(d.agentConfig).toEqual([
      { kind: "dot-claude", path: ".claude/" },
      { kind: "opencode", path: ".opencode/" },
      { kind: "claude-md", path: "CLAUDE.md" },
      { kind: "opencode-json", path: "opencode.json" },
      { kind: "agents-md", path: "web/AGENTS.md" },
    ]);
  });

  it("lists existing docs", async () => {
    const d = await diagnose(await fx(FIXTURES["node-simple"]));
    expect(d.docs).toEqual(["README.md", "docs/guide.md"]);
  });
});

describe("T-08 secrets", () => {
  it("detects path, line and kind; honors .gitignore and templates", async () => {
    const d = await diagnose(await fx(secretFixture(), { commit: true }));
    expect(d.secrets).toEqual([
      { file: ".env", line: 1, kind: "env-file" },
      { file: ".env", line: 1, kind: "generic-secret" },
      { file: "scripts/deploy.sh", line: 3, kind: "generic-secret" },
      { file: "scripts/deploy.sh", line: 3, kind: "github-token" },
      { file: "src/config.js", line: 1, kind: "aws-access-key" },
    ]);
  });

  it("without git it scans everything, including what would be ignored", async () => {
    const d = await diagnose(await fx(secretFixture()));
    expect(d.secrets.some((s) => s.file === ".env.local")).toBe(true);
  });

  it("never includes a secret value in the output", async () => {
    const d = await diagnose(await fx(secretFixture()));
    const out = JSON.stringify(d);
    for (const value of Object.values(FAKE)) expect(out).not.toContain(value);
  });
});

describe("T-09 read-only invariant", () => {
  it.each(Object.keys(FIXTURES))(
    "%s: the tree does not change",
    async (name) => {
      const root = await fx(FIXTURES[name as keyof typeof FIXTURES], {
        commit: true,
      });
      const index = path.join(root, ".git", "index");
      const before = await hashTree(root);
      const mtime = statSync(index).mtimeMs;
      const d = await diagnose(root);
      expect(await hashTree(root)).toBe(before);
      expect(statSync(index).mtimeMs).toBe(mtime);
      expect(d.treeHash).toBe(before);
    },
  );
});

describe("false-positive filters", () => {
  it("without git it skips virtual environments and caches", async () => {
    const d = await diagnose(
      await fx({
        "app.py": "x = 1\n",
        ".venv-test/lib/site-packages/pkg/mod.py": `TOKEN = "${FAKE.generic}"\n`,
        ".pytest_cache/v/cache/nodeids": `PASSWORD=${FAKE.generic}\n`,
        "pkg.egg-info/PKG-INFO": "x\n",
      }),
    );
    expect(d.secrets).toEqual([]);
  });

  it("does not flag code as a generic secret", async () => {
    const d = await diagnose(
      await fx({
        "src/a.ts": [
          "export const SECRET_PATTERNS: ReadonlyArray<{ kind: string }> = [];",
          "const token = getToken();",
          "password: SecretFinding[];",
          // biome-ignore lint/suspicious/noTemplateCurlyInString: intentional literal
          "API_KEY=${API_KEY}",
          "TOKEN=OTHER_ENV_VAR",
          "",
        ].join("\n"),
      }),
    );
    expect(d.secrets).toEqual([]);
  });
});
