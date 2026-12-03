import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { scratchDir } from "../../src/core/temp.js";

export type FileMap = Record<string, string>;

export interface FixtureOptions {
  /** Initializes a git repo. */
  git?: boolean;
  /** Commits everything after creating the files (requires git). */
  commit?: boolean;
}

function runGit(cwd: string, args: string[]): void {
  execFileSync(
    "git",
    [
      "-c",
      "user.name=forja-test",
      "-c",
      "user.email=forja-test@example.invalid",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    { cwd, stdio: "ignore" },
  );
}

/** Creates a test repo in a temp folder. Fixtures live in code, not in the repo. */
export async function makeFixture(
  files: FileMap,
  opts: FixtureOptions = {},
): Promise<string> {
  const root = await scratchDir("forja-fx-");
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(root, ...rel.split("/"));
    await mkdir(path.dirname(abs), { recursive: true });
    await writeFile(abs, content);
  }
  if (opts.git || opts.commit) {
    runGit(root, ["init", "-q", "-b", "main"]);
    if (opts.commit) {
      runGit(root, ["add", "-A"]);
      runGit(root, ["commit", "-q", "--allow-empty", "-m", "fixture"]);
    }
  }
  return root;
}

const json = (v: unknown) => `${JSON.stringify(v, null, 2)}\n`;

export const FIXTURES = {
  empty: {} as FileMap,

  "node-simple": {
    "package.json": json({
      name: "game",
      private: true,
      scripts: { test: "vitest run", build: "tsc -p .", lint: "biome check ." },
      dependencies: { phaser: "^3.80.0" },
      devDependencies: { typescript: "^5.0.0", vite: "^5.0.0" },
    }),
    "package-lock.json": "{}\n",
    "tsconfig.json": "{}\n",
    "src/main.ts": "export const x = 1;\n",
    "src/physics/body.ts": "export const g = 9.8;\n",
    "src/levels/one.ts": "export const level = 1;\n",
    "test/physics/body.test.ts": "// test\n",
    ".github/workflows/deploy.yml":
      "jobs:\n  deploy:\n    steps:\n      - uses: actions/deploy-pages@v4\n",
    "README.md": "# Game\n\n2D platformer for the browser.\n",
    "docs/guide.md": "# Guide\n",
  } as FileMap,

  "python-simple": {
    "pyproject.toml":
      '[project]\nname = "api"\ndependencies = ["fastapi>=0.110"]\n\n[tool.pytest.ini_options]\ntestpaths = ["tests"]\n\n[tool.ruff]\nline-length = 100\n',
    "uv.lock": "",
    "app/main.py": "app = None\n",
    "tests/test_main.py": "def test_ok():\n    assert True\n",
  } as FileMap,

  monorepo: {
    "package.json": json({
      name: "mono",
      private: true,
      workspaces: ["packages/*"],
      scripts: { build: "turbo build" },
    }),
    "pnpm-lock.yaml": "",
    "packages/a/package.json": json({ name: "a" }),
    "packages/b/package.json": json({ name: "b" }),
    "packages/a/index.js": "module.exports = 1;\n",
  } as FileMap,

  "with-agents-md": {
    "AGENTS.md": "# Previous instructions\n\nUse tabs.\n",
    "package.json": json({
      name: "x",
      scripts: { test: 'echo "Error: no test specified" && exit 1' },
    }),
    "index.js": "console.log(1);\n",
    Makefile: "build:\n\tnode build.js\n\nlint:\n\teslint .\n",
  } as FileMap,

  "with-claude-md": {
    "CLAUDE.md": "# Project\n\nPrevious team rules.\n",
    ".claude/agents/reviewer.md":
      "---\nname: reviewer\ndescription: reviews\n---\n",
    ".claude/settings.json": "{}\n",
    "web/AGENTS.md": "# Web\n",
    ".opencode/agents/x.md": "x\n",
    "opencode.json": "{}\n",
    "src/a.ts": "export {};\n",
  } as FileMap,
};

/** Test secrets built at runtime: they never appear as literals in the repo. */
export const FAKE = {
  aws: ["AKIA", "Q7ZK3M2N", "X4V8R1PT"].join(""),
  github: `ghp_${"Zq9".repeat(12)}`,
  generic: ["s3cr3t", "Value", "Real", "42"].join(""),
};

export function secretFixture(): FileMap {
  return {
    "src/config.js": `export const key = "${FAKE.aws}";\nexport const ok = 1;\n`,
    "scripts/deploy.sh": `#!/bin/sh\n\nTOKEN=${FAKE.github}\n`,
    ".env": `DB_PASSWORD=${FAKE.generic}\n`,
    ".env.example": "API_KEY=your_api_key_here\nDB_PASSWORD=changeme\n",
    ".env.local": `API_KEY=${FAKE.generic}\n`,
    ".gitignore": ".env.local\n",
    "README.md": "# Project\n",
  };
}
