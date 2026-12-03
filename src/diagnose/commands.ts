import { readJson, readText } from "./files.js";
import type { PackageJson, StackInfo } from "./stack.js";

export interface DetectedCommand {
  command: string;
  source: string;
  confidence: "high" | "low";
}

export type CommandKind = "test" | "build" | "lint";
export type DetectedCommands = Partial<Record<CommandKind, DetectedCommand>>;

const NPM_DEFAULT_TEST = /no test specified/;

function runScript(pm: string, script: string): string {
  if (script === "test") return pm === "npm" ? "npm test" : `${pm} test`;
  if (pm === "yarn" || pm === "pnpm" || pm === "bun")
    return `${pm} run ${script}`;
  return `npm run ${script}`;
}

const SCRIPT_CANDIDATES: Record<CommandKind, string[]> = {
  test: ["test", "test:unit", "tests"],
  build: ["build", "compile"],
  lint: ["lint", "check", "lint:check"],
};

function makeTargets(makefile: string): Set<string> {
  const targets = new Set<string>();
  for (const m of makefile.matchAll(/^([A-Za-z0-9_.-]+)\s*:(?!=)/gm)) {
    if (m[1]) targets.add(m[1]);
  }
  return targets;
}

export async function detectCommands(
  root: string,
  files: string[],
  stack: StackInfo,
): Promise<DetectedCommands> {
  const result: DetectedCommands = {};
  const set = (kind: CommandKind, value: DetectedCommand) => {
    if (!result[kind]) result[kind] = value;
  };

  const pkg = files.includes("package.json")
    ? await readJson<PackageJson>(root, "package.json")
    : null;
  const pm = stack.packageManager ?? "npm";
  if (pkg?.scripts) {
    for (const kind of ["test", "build", "lint"] as CommandKind[]) {
      const script = SCRIPT_CANDIDATES[kind].find((s) => {
        const body = pkg.scripts?.[s];
        return (
          body !== undefined && !(s === "test" && NPM_DEFAULT_TEST.test(body))
        );
      });
      if (script) {
        set(kind, {
          command: runScript(pm, script),
          source: `package.json#scripts.${script}`,
          confidence: "high",
        });
      }
    }
  }

  const makefile = files.includes("Makefile")
    ? await readText(root, "Makefile")
    : null;
  if (makefile) {
    const targets = makeTargets(makefile);
    for (const kind of ["test", "build", "lint"] as CommandKind[]) {
      if (targets.has(kind))
        set(kind, {
          command: `make ${kind}`,
          source: "Makefile",
          confidence: "high",
        });
    }
  }

  if (stack.languages.includes("python")) {
    const pyproject = (await readText(root, "pyproject.toml")) ?? "";
    const reqs = files.some((f) => /^requirements[^/]*\.txt$/.test(f));
    const hasTests = files.some((f) =>
      /(^|\/)(test_[^/]*|[^/]*_test)\.py$/.test(f),
    );
    if (/\[tool\.pytest|pytest/.test(pyproject) || (reqs && hasTests)) {
      set("test", {
        command: "pytest",
        source: "pyproject.toml / tests",
        confidence: /\[tool\.pytest/.test(pyproject) ? "high" : "low",
      });
    }
    if (/\[tool\.ruff/.test(pyproject))
      set("lint", {
        command: "ruff check .",
        source: "pyproject.toml#tool.ruff",
        confidence: "high",
      });
  }

  if (files.includes("go.mod")) {
    set("test", {
      command: "go test ./...",
      source: "go.mod",
      confidence: "low",
    });
    set("build", {
      command: "go build ./...",
      source: "go.mod",
      confidence: "low",
    });
  }
  if (files.includes("Cargo.toml")) {
    set("test", {
      command: "cargo test",
      source: "Cargo.toml",
      confidence: "low",
    });
    set("build", {
      command: "cargo build",
      source: "Cargo.toml",
      confidence: "low",
    });
  }

  return result;
}
