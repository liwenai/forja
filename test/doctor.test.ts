import { execFileSync } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { generateClaudeCode } from "../src/adapters/claude-code.js";
import { hashTree } from "../src/core/tree-hash.js";
import { type CheckId, runDoctor } from "../src/doctor/index.js";
import { evidenceProblem } from "../src/doctor/trace.js";
import { main } from "../src/main.js";
import { applyPlan } from "../src/plan/apply.js";
import { buildPlan } from "../src/plan/plan.js";
import {
  type Answers,
  answersToManifest,
  CONTEXT_PATH,
  stringifyContext,
} from "../src/wizard/answers.js";
import { suggestSpecialists } from "../src/wizard/suggest.js";
import { FIXTURES, makeFixture, secretFixture } from "./helpers/fixtures.js";

const roots: string[] = [];
afterEach(async () => {
  for (const r of roots.splice(0))
    await rm(r, { recursive: true, force: true });
});

const git = (root: string, args: string[]) =>
  execFileSync("git", ["-C", root, ...args], { encoding: "utf8" }).trim();
const p = (root: string, rel: string) => path.join(root, ...rel.split("/"));
const read = (root: string, rel: string) => readFile(p(root, rel), "utf8");
async function write(root: string, rel: string, content: string) {
  await mkdir(path.dirname(p(root, rel)), { recursive: true });
  await writeFile(p(root, rel), content);
}
async function edit(root: string, rel: string, fn: (s: string) => string) {
  await write(root, rel, fn(await read(root, rel)));
}

/** healthy framework: node-simple adopted with Forja and committed. */
async function healthyFramework(): Promise<string> {
  const root = await makeFixture(FIXTURES["node-simple"], { commit: true });
  roots.push(root);
  const files = execFileSync("git", ["-C", root, "ls-files"], {
    encoding: "utf8",
  })
    .trim()
    .split("\n");
  const answers: Answers = {
    answersVersion: 1,
    runtime: "claude-code",
    mode: "adopt",
    domain: "Platform game",
    criticalRules: ["No network at runtime"],
    specialists: suggestSpecialists(files, "npm test"),
  };
  const { manifest, extras } = answersToManifest(
    answers,
    null,
    root,
    "2026-12-03",
  );
  const generated = await generateClaudeCode(manifest, extras);
  const plan = await buildPlan(root, generated, [
    { path: CONTEXT_PATH, content: stringifyContext(extras) },
  ]);
  await applyPlan(root, plan, {
    approvedHash: plan.hash,
    branch: "forja/adopt",
  });
  git(root, ["add", "-A"]);
  git(root, [
    "-c",
    "user.email=t@t",
    "-c",
    "user.name=t",
    "commit",
    "-qm",
    "forja",
  ]);
  return root;
}

async function checksOf(root: string): Promise<CheckId[]> {
  return [
    ...new Set((await runDoctor(root)).findings.map((f) => f.check)),
  ].sort();
}

describe("forja doctor (T-23 to T-25)", () => {
  it("healthy framework: green, no findings and no writes", async () => {
    const root = await healthyFramework();
    const before = await hashTree(root);
    const r = await runDoctor(root);
    expect(r.findings).toEqual([]);
    expect(r.ok).toBe(true);
    expect(await hashTree(root)).toBe(before);
  });

  const cases: Array<[CheckId, string, (root: string) => Promise<void>]> = [
    [
      "DOC-01",
      "invalid forja.json",
      (r) => edit(r, "forja.json", (s) => s.replace('"0.1.0"', '"9.9.9"')),
    ],
    [
      "DOC-02",
      "broken link",
      (r) =>
        edit(
          r,
          "AGENTS.md",
          (s) => `${s}\nSee [guide](docs/framework/missing.md).\n`,
        ),
    ],
    [
      "DOC-03",
      "task cites a missing RF",
      (r) =>
        edit(r, "TASKS.md", (s) =>
          s.replace(
            "## Releases",
            "- [ ] T-02 Something (RF-77) · P1\n\n## Releases",
          ),
        ),
    ],
    [
      "DOC-04",
      "task [x] without evidence",
      (r) => edit(r, "TASKS.md", (s) => s.replace("- [ ] T-01", "- [x] T-01")),
    ],
    [
      "DOC-05",
      "two specialists on the same pattern",
      (r) =>
        edit(r, "forja.json", (s) => {
          const m = JSON.parse(s);
          m.roles.push({
            id: "other-dev",
            kind: "specialist",
            description: "x",
            permissions: { write: ["src/physics/**"], bash: [] },
          });
          return JSON.stringify(m, null, 2);
        }),
    ],
    [
      "DOC-06",
      "release with short SHA",
      (r) =>
        edit(
          r,
          "TASKS.md",
          (s) => `${s}| 2026-12-03 | abc1234 | AUTHORIZED | ses-1 |\n`,
        ),
    ],
    [
      "DOC-07",
      "missing script",
      (r) =>
        edit(r, "forja.json", (s) => {
          const m = JSON.parse(s);
          m.commands.lint = "npm run missing";
          return JSON.stringify(m, null, 2);
        }),
    ],
    [
      "DOC-08",
      "core subagent edited",
      (r) =>
        edit(r, ".claude/agents/architect.md", (s) => `${s}\nMore stuff.\n`),
    ],
    [
      "DOC-09",
      "unclosed marker",
      (r) =>
        edit(
          r,
          "AGENTS.md",
          (s) => `${s}\n<!-- forja:user id=new -->\nno closing\n`,
        ),
    ],
    [
      "DOC-10",
      "core block edited",
      (r) =>
        edit(r, "docs/framework/delegation.md", (s) =>
          s.replace(/(<!-- forja:core[^\n]*\n)/, "$1Local note.\n"),
        ),
    ],
    [
      "DOC-11",
      "feature without VERIFICATION.md",
      async (r) => {
        for (const f of ["SPEC.md", "PLAN.md", "TASKS.md"])
          await write(r, `docs/specs/FEAT-0001-something/${f}`, "# x\n");
      },
    ],
    [
      "DOC-12",
      "committed secret",
      async (r) => {
        for (const [f, c] of Object.entries(secretFixture()))
          await write(r, f, c);
      },
    ],
    [
      "DOC-13",
      "Agent in tools",
      (r) =>
        edit(r, ".claude/agents/physics-dev.md", (s) =>
          s.replace(/^tools: (.*)$/m, "tools: $1, Agent"),
        ),
    ],
  ];

  for (const [id, what, mutate] of cases) {
    it(`${id} red: ${what}`, async () => {
      const root = await healthyFramework();
      await mutate(root);
      const r = await runDoctor(root);
      expect(r.findings.map((f) => f.check)).toContain(id);
      const own = r.findings.filter((f) => f.check === id);
      expect(own.every((f) => f.message.length > 0)).toBe(true);
      if (id === "DOC-10" || id === "DOC-12")
        expect(own[0]?.severity).toBe("warning");
      else expect(r.ok).toBe(false);
    });
  }

  it("DOC-08: forja.json changes (new specialist) and .claude/ does not", async () => {
    const root = await healthyFramework();
    await edit(root, "forja.json", (s) => {
      const m = JSON.parse(s);
      m.roles.push({
        id: "ui-dev",
        kind: "specialist",
        description: "UI",
        permissions: { write: ["src/ui/**"], bash: [] },
      });
      return JSON.stringify(m, null, 2);
    });
    const r = await runDoctor(root);
    expect(
      r.findings.filter((f) => f.check === "DOC-08").map((f) => f.file),
    ).toContain(".claude/agents/ui-dev.md");
  });

  it("DOC-08: subagent that is not in forja.json", async () => {
    const root = await healthyFramework();
    await write(
      root,
      ".claude/agents/ghost.md",
      "---\nname: ghost\ndescription: x\ntools: Read\n---\n",
    );
    expect(await checksOf(root)).toEqual(["DOC-08"]);
  });

  it("DOC-13: broken YAML, unknown field and missing tools", async () => {
    const root = await healthyFramework();
    await write(
      root,
      ".claude/agents/physics-dev.md",
      "---\nname: physics-dev\ndescription: [unclosed\n---\n",
    );
    await edit(root, ".claude/agents/levels-dev.md", (s) =>
      s
        .replace(/^tools: .*\n/m, "")
        .replace("model: inherit", "model: inherit\ncolour: red"),
    );
    const msgs = (await runDoctor(root)).findings
      .filter((f) => f.check === "DOC-13")
      .map((f) => f.message);
    expect(msgs.some((m) => m.startsWith("invalid YAML"))).toBe(true);
    expect(msgs).toContain(
      "unknown field «colour» (Claude Code silently ignores it)",
    );
    expect(msgs.some((m) => m.startsWith("missing «tools»"))).toBe(true);
  });

  it("DOC-04 accepts valid evidence and rejects a non-zero exit", async () => {
    expect(
      evidenceProblem(
        "  - Evidence: `npm test` → exit 0 · 2026-12-03 · sha abc1234",
      ),
    ).toBeNull();
    expect(
      evidenceProblem("  - Evidence: human review · 2026-12-03 · sha abc1234"),
    ).toBeNull();
    expect(
      evidenceProblem(
        "  - Evidence: `npm test` → exit 1 · 2026-12-03 · sha abc1234",
      ),
    ).toMatch(/exit 1/);
    expect(
      evidenceProblem(
        "  - Evidence: `npm test` → exit 0 · 2026-13-40 · sha abc1234",
      ),
    ).toMatch(/date/);
    expect(evidenceProblem("  - Evidence: done")).toMatch(/sha/);
    // Repositories adopted in Spanish keep working.
    expect(
      evidenceProblem(
        "  - Evidencia: `npm test` → exit 0 · 2026-12-03 · sha abc1234",
      ),
    ).toBeNull();
  });

  it("DOC-06: complete release has no finding; DOC-11: closed feature with verdict, green", async () => {
    const root = await healthyFramework();
    await edit(
      root,
      "TASKS.md",
      (s) => `${s}| 2026-12-03 | ${"a".repeat(40)} | AUTHORIZED | ses-1 |\n`,
    );
    const d = "docs/specs/FEAT-0001-jump";
    await write(root, `${d}/SPEC.md`, "# s\n");
    await write(root, `${d}/PLAN.md`, "# p\n");
    await write(
      root,
      `${d}/TASKS.md`,
      "| Status | ID |\n|---|---|\n| [x] | FT-01 | x | `npm test` → exit 0 · 2026-12-03 · sha abc1234 |\n",
    );
    await write(
      root,
      `${d}/VERIFICATION.md`,
      "# v\n\n## Verdict\n\n<template>\n",
    );
    expect(await checksOf(root)).toEqual(["DOC-11"]);
    await write(
      root,
      `${d}/VERIFICATION.md`,
      "# v\n\n## Verdict\n\nApproved: tests and QA green.\n",
    );
    expect(await checksOf(root)).toEqual([]);
  });

  it("CLI: code 1 when red, 0 when green, stable --json", async () => {
    const root = await healthyFramework();
    const out: string[] = [];
    const io = {
      out: (t: string) => out.push(t),
      err: () => {},
      interactive: false,
    };
    expect(await main(["doctor", root], io)).toBe(0);
    expect(out.join("")).toContain("Result: green");
    await edit(root, "TASKS.md", (s) => s.replace("- [ ] T-01", "- [x] T-01"));
    out.length = 0;
    expect(await main(["doctor", root, "--json"], io)).toBe(1);
    const j = JSON.parse(out.join(""));
    expect(j).toMatchObject({ doctorVersion: 1, ok: false, errors: 1 });
    expect(j.findings[0]).toMatchObject({ check: "DOC-04", file: "TASKS.md" });
  });

  it("repo without forja: DOC-01 says how to start", async () => {
    const root = await makeFixture(FIXTURES["node-simple"], { commit: true });
    roots.push(root);
    const r = await runDoctor(root);
    expect(r.findings).toEqual([
      {
        check: "DOC-01",
        severity: "error",
        file: "forja.json",
        message: "missing; run forja adopt",
      },
    ]);
  });

  it("performance: < 2 s with 5,000 files", async () => {
    const root = await healthyFramework();
    for (let i = 0; i < 50; i++) {
      await mkdir(p(root, `src/gen/d${i}`), { recursive: true });
      await Promise.all(
        Array.from({ length: 100 }, (_, j) =>
          writeFile(
            p(root, `src/gen/d${i}/f${j}.ts`),
            `export const v${j} = ${j};\n`,
          ),
        ),
      );
    }
    const t = performance.now();
    const r = await runDoctor(root);
    expect(performance.now() - t).toBeLessThan(2000);
    expect(r.ok).toBe(true);
  }, 30_000);
});

describe("doctor: more branches", () => {
  const msgs = async (root: string, id: CheckId) =>
    (await runDoctor(root)).findings
      .filter((f) => f.check === id)
      .map((f) => f.message);

  it("DOC-01: broken JSON and invalid schema", async () => {
    const root = await healthyFramework();
    await write(root, "forja.json", "{ broken");
    expect((await msgs(root, "DOC-01"))[0]).toMatch(/invalid JSON/);
    await write(
      root,
      "forja.json",
      JSON.stringify({ framework: { version: "0.1.0" } }),
    );
    expect((await msgs(root, "DOC-01")).length).toBeGreaterThan(0);
  });

  it("DOC-05: forbidden allow in settings", async () => {
    const root = await healthyFramework();
    await edit(root, ".claude/settings.json", (s) => {
      const j = JSON.parse(s);
      j.permissions.allow.push("Bash(git push origin main)", "Bash");
      return JSON.stringify(j, null, 2);
    });
    expect(await msgs(root, "DOC-05")).toEqual([
      "allow rule too broad or forbidden: Bash(git push origin main)",
      "allow rule too broad or forbidden: Bash",
    ]);
  });

  it("DOC-07: make, pnpm and no package.json", async () => {
    const root = await healthyFramework();
    await edit(root, "forja.json", (s) => {
      const m = JSON.parse(s);
      m.commands = {
        test: "make test",
        build: "pnpm compile",
        lint: "make lint && npm run lint",
      };
      m.roles = m.roles.map(
        (r: { id: string; permissions: { bash: string[] } }) =>
          r.id === "security-auditor"
            ? { ...r, permissions: { ...r.permissions, bash: [] } }
            : r,
      );
      return JSON.stringify(m, null, 2);
    });
    await write(root, "Makefile", "test:\n\techo ok\n");
    expect(await msgs(root, "DOC-07")).toEqual([
      "commands.build «pnpm compile»: package.json has no script «compile»",
      "commands.lint «make lint && npm run lint»: the Makefile has no target «lint»",
    ]);
    await rm(p(root, "package.json"));
    await rm(p(root, "Makefile"));
    expect(await msgs(root, "DOC-07")).toContain(
      "commands.test «make test»: there is no Makefile",
    );
  });

  it("DOC-08: settings without hook or rules, missing file and out-of-sync CLAUDE.md block", async () => {
    const root = await healthyFramework();
    await write(
      root,
      ".claude/settings.json",
      JSON.stringify({ permissions: { allow: [] } }),
    );
    await rm(p(root, ".claude/skills/qa/SKILL.md"));
    // forja.json changes (without Context7 → with Context7): the CLAUDE.md block stays as in the base.
    await edit(root, "forja.json", (s) => {
      const m = JSON.parse(s);
      m.tools = { optional: ["context7"] };
      return JSON.stringify(m, null, 2);
    });
    const m = await msgs(root, "DOC-08");
    expect(m).toContain("missing forja-guard PreToolUse hook");
    expect(
      m.some((x) => x.startsWith("missing rules in permissions.deny")),
    ).toBe(true);
    expect(m).toContain("missing; run forja adopt to regenerate it");
  });

  it("DOC-08: core equal to base but forja.json differs → regenerate", async () => {
    const root = await healthyFramework();
    await edit(root, "forja.json", (s) => {
      const m = JSON.parse(s);
      m.commands.test = "npm run lint";
      return JSON.stringify(m, null, 2);
    });
    const m = await msgs(root, "DOC-08");
    expect(m.some((x) => x.startsWith("does not match forja.json"))).toBe(true);
  });

  it("DOC-08: reports a missing .forja/context.json", async () => {
    const root = await healthyFramework();
    await rm(p(root, CONTEXT_PATH));
    expect(
      (await msgs(root, "DOC-08")).some((x) =>
        x.includes(".forja/context.json is missing"),
      ),
    ).toBe(true);
  });

  it("DOC-13: skill with missing agent, no frontmatter and different name", async () => {
    const root = await healthyFramework();
    await edit(root, ".claude/skills/qa/SKILL.md", (s) =>
      s.replace("agent: qa-reviewer", "agent: nobody"),
    );
    await write(root, ".claude/skills/loose/SKILL.md", "no frontmatter\n");
    await write(
      root,
      ".claude/skills/other/SKILL.md",
      "---\nname: different\ndescription: x\n---\n",
    );
    await write(root, ".claude/skills/list/SKILL.md", "---\n- a\n---\n");
    const m = await msgs(root, "DOC-13");
    expect(m).toContain("agent «nobody» does not exist in .claude/agents/");
    expect(m.some((x) => x.startsWith("missing frontmatter"))).toBe(true);
    expect(m).toContain("name «different» does not match «other»");
    expect(m).toContain("the frontmatter is not a key: value map");
  });

  it("DOC-03: duplicates and missing FEAT; DOC-04: malformed evidence; DOC-06: verdict and session", async () => {
    const root = await healthyFramework();
    await edit(root, "SPEC.md", (s) =>
      s.replace("| RNF-90 |", "| RNF-90 | x | P0 |\n| RNF-90 |"),
    );
    await edit(root, "TASKS.md", (s) =>
      s.replace(
        "## Releases",
        "- [ ] T-01 Repeated (FEAT-0042) · P1\n  - Evidence: `npm test` → exit 2 · 2026-12-03 · sha abc1234\n\n## Releases",
      ),
    );
    await edit(
      root,
      "TASKS.md",
      (s) => `${s}| 2026-12-03 | ${"b".repeat(40)} | maybe |  |\n`,
    );
    const r = await runDoctor(root);
    const by = (id: CheckId) =>
      r.findings.filter((f) => f.check === id).map((f) => f.message);
    expect(by("DOC-03")).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^RNF-90 duplicated/),
        expect.stringMatching(/^T-01 duplicated/),
        "T-01 cites FEAT-0042, which does not exist in docs/specs/",
      ]),
    );
    expect(by("DOC-04")).toEqual([
      "T-01: invalid evidence (the command ended with exit 2)",
    ]);
    expect(by("DOC-06")).toEqual([
      "release without a valid verdict: «maybe»",
      "release without an auditor session",
    ]);
  });

  it("format: warnings when green, and a failing check is reported", async () => {
    const { formatDoctor } = await import("../src/doctor/index.js");
    const text = formatDoctor({
      doctorVersion: 1,
      ok: true,
      errors: 0,
      warnings: 1,
      findings: [
        {
          check: "DOC-12",
          severity: "warning",
          file: "a.env",
          line: 2,
          message: "possible secret",
        },
      ],
    });
    expect(text).toContain("! DOC-12");
    expect(text).toContain("a.env:2  possible secret");
    expect(text).toContain("Result: green (1 warning)");
    const root = await healthyFramework();
    await write(root, ".claude/agents/x.md", "---\nname: x\n---\n");
    await rm(p(root, ".claude/agents/x.md"));
    expect((await runDoctor(root)).ok).toBe(true);
  });
});

describe("doctor: table tasks, ranges and baseline", () => {
  it("table tasks with RF ranges count as traceability", async () => {
    const { citedIds, parseTasks } = await import("../src/doctor/trace.js");
    expect(citedIds("RF-01–05, RNF-01 and RF-07-RF-08 · FEAT-0002")).toEqual(
      expect.arrayContaining([
        "RF-01",
        "RF-03",
        "RF-05",
        "RNF-01",
        "RF-07",
        "RF-08",
        "FEAT-0002",
      ]),
    );
    const t = parseTasks(
      "| Status | Task |\n|---|---|\n| [x] | T-04 Jump | T-03 | RF-03, RF-04 | ok |\n",
    );
    expect(t[0]).toMatchObject({ id: "T-04", done: true, row: true });
  });

  it("RF defined only in a feature spec: warning", async () => {
    const root = await healthyFramework();
    await write(
      root,
      "docs/specs/FEAT-0005-campaign/SPEC.md",
      "| ID | P | Req |\n|---|---|---|\n| **RF-19** | P0 | Story |\n",
    );
    for (const f of ["PLAN.md", "TASKS.md", "VERIFICATION.md"])
      await write(root, `docs/specs/FEAT-0005-campaign/${f}`, "# x\n");
    await edit(root, "TASKS.md", (s) =>
      s.replace(
        "## Releases",
        "- [ ] T-02 Picker (RF-19, RF-99) · P1\n\n## Releases",
      ),
    );
    const f = (await runDoctor(root)).findings.filter(
      (x) => x.check === "DOC-03",
    );
    expect(f).toEqual([
      expect.objectContaining({
        severity: "warning",
        message:
          "T-02 cites RF-19, defined in FEAT-0005 but not registered in SPEC.md",
      }),
      expect.objectContaining({
        severity: "error",
        message: "T-02 cites RF-99, which is not defined in SPEC.md",
      }),
    ]);
  });

  it("closed before adoption is a warning; closed after, an error; the baseline is not recomputed", async () => {
    const { runAdopt } = await import("../src/commands/adopt.js");
    const files = {
      ...FIXTURES["node-simple"],
      "SPEC.md":
        "# S\n\n| ID | P | Req |\n|---|---|---|\n| RF-01 | P0 | Jump |\n",
      "TASKS.md":
        "# T\n\n| Status | Task | Req |\n|---|---|---|\n| [x] | T-01 Jump | RF-01 | done |\n| [ ] | T-02 Other | RF-01 | |\n",
    };
    const root = await makeFixture(files, { commit: true });
    roots.push(root);
    const ans = path.join(root, "..", `ans-${path.basename(root)}.json`);
    await writeFile(
      ans,
      JSON.stringify({
        answersVersion: 1,
        runtime: "claude-code",
        mode: "adopt",
        domain: "x",
      }),
    );
    const run = async (approve?: string) => {
      const out: string[] = [];
      const code = await runAdopt({
        root,
        mode: "adopt",
        answers: ans,
        branch: `forja/a${Math.random().toString(36).slice(2, 7)}`,
        allowDirty: true,
        ...(approve ? { approve } : {}),
        interactive: false,
        prompter: null,
        out: (t) => out.push(t),
        err: (t) => out.push(t),
      });
      return { code, out: out.join("") };
    };
    const plan = await run();
    await run(/--approve ([0-9a-f]{64})/.exec(plan.out)?.[1]);
    git(root, ["add", "-A"]);
    git(root, [
      "-c",
      "user.email=t@t",
      "-c",
      "user.name=t",
      "commit",
      "-qm",
      "f",
    ]);
    let r = await runDoctor(root);
    const t01 = r.findings.find((f) => f.message.startsWith("T-01"));
    expect(t01).toMatchObject({ check: "DOC-04", severity: "warning" });
    expect(r.findings.filter((f) => f.check === "DOC-03")).toEqual([]);

    await edit(root, "TASKS.md", (s) =>
      s.replace("| [ ] | T-02", "| [x] | T-02"),
    );
    git(root, [
      "-c",
      "user.email=t@t",
      "-c",
      "user.name=t",
      "commit",
      "-qam",
      "close T-02",
    ]);
    const baseBefore = await read(root, ".forja/baseline.json");
    expect(JSON.parse(baseBefore).tasks).toEqual(["T-01"]);
    const again = await run();
    await run(/--approve ([0-9a-f]{64})/.exec(again.out)?.[1]);
    expect(await read(root, ".forja/baseline.json")).toBe(baseBefore);
    r = await runDoctor(root);
    expect(r.findings.find((f) => f.message.startsWith("T-02"))).toMatchObject({
      severity: "error",
    });
  });
});
