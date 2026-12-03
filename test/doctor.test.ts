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

/** marco-sano: node-simple adoptado con Forja y con un commit. */
async function marcoSano(): Promise<string> {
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
    domain: "Juego de plataformas",
    criticalRules: ["Sin red en tiempo de ejecución"],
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

describe("forja doctor (T-23 a T-25)", () => {
  it("marco-sano: verde, sin hallazgos y sin escribir", async () => {
    const root = await marcoSano();
    const before = await hashTree(root);
    const r = await runDoctor(root);
    expect(r.findings).toEqual([]);
    expect(r.ok).toBe(true);
    expect(await hashTree(root)).toBe(before);
  });

  const cases: Array<[CheckId, string, (root: string) => Promise<void>]> = [
    [
      "DOC-01",
      "forja.json inválido",
      (r) => edit(r, "forja.json", (s) => s.replace('"0.1.0"', '"9.9.9"')),
    ],
    [
      "DOC-02",
      "enlace roto",
      (r) =>
        edit(
          r,
          "AGENTS.md",
          (s) => `${s}\nVer [guía](docs/framework/no-existe.md).\n`,
        ),
    ],
    [
      "DOC-03",
      "tarea cita RF inexistente",
      (r) =>
        edit(r, "TASKS.md", (s) =>
          s.replace(
            "## Releases",
            "- [ ] T-02 Algo (RF-77) · P1\n\n## Releases",
          ),
        ),
    ],
    [
      "DOC-04",
      "tarea [x] sin evidencia",
      (r) => edit(r, "TASKS.md", (s) => s.replace("- [ ] T-01", "- [x] T-01")),
    ],
    [
      "DOC-05",
      "dos especialistas sobre el mismo patrón",
      (r) =>
        edit(r, "forja.json", (s) => {
          const m = JSON.parse(s);
          m.roles.push({
            id: "otro-dev",
            kind: "specialist",
            description: "x",
            permissions: { write: ["src/physics/**"], bash: [] },
          });
          return JSON.stringify(m, null, 2);
        }),
    ],
    [
      "DOC-06",
      "release con SHA corto",
      (r) =>
        edit(
          r,
          "TASKS.md",
          (s) => `${s}| 2026-12-03 | abc1234 | AUTORIZADO | ses-1 |\n`,
        ),
    ],
    [
      "DOC-07",
      "script inexistente",
      (r) =>
        edit(r, "forja.json", (s) => {
          const m = JSON.parse(s);
          m.commands.lint = "npm run no-existe";
          return JSON.stringify(m, null, 2);
        }),
    ],
    [
      "DOC-08",
      "subagente del núcleo editado",
      (r) =>
        edit(r, ".claude/agents/architect.md", (s) => `${s}\nMás cosas.\n`),
    ],
    [
      "DOC-09",
      "marcador sin cerrar",
      (r) =>
        edit(
          r,
          "AGENTS.md",
          (s) => `${s}\n<!-- forja:user id=nuevo -->\nsin cierre\n`,
        ),
    ],
    [
      "DOC-10",
      "bloque del núcleo editado",
      (r) =>
        edit(r, "docs/framework/delegation.md", (s) =>
          s.replace(/(<!-- forja:core[^\n]*\n)/, "$1Nota local.\n"),
        ),
    ],
    [
      "DOC-11",
      "feature sin VERIFICATION.md",
      async (r) => {
        for (const f of ["SPEC.md", "PLAN.md", "TASKS.md"])
          await write(r, `docs/specs/FEAT-0001-algo/${f}`, "# x\n");
      },
    ],
    [
      "DOC-12",
      "secreto versionado",
      async (r) => {
        for (const [f, c] of Object.entries(secretFixture()))
          await write(r, f, c);
      },
    ],
    [
      "DOC-13",
      "Agent en tools",
      (r) =>
        edit(r, ".claude/agents/physics-dev.md", (s) =>
          s.replace(/^tools: (.*)$/m, "tools: $1, Agent"),
        ),
    ],
  ];

  for (const [id, what, mutate] of cases) {
    it(`${id} en rojo: ${what}`, async () => {
      const root = await marcoSano();
      await mutate(root);
      const r = await runDoctor(root);
      expect(r.findings.map((f) => f.check)).toContain(id);
      const own = r.findings.filter((f) => f.check === id);
      expect(own.every((f) => f.message.length > 0)).toBe(true);
      if (id === "DOC-10" || id === "DOC-12")
        expect(own[0]?.severity).toBe("aviso");
      else expect(r.ok).toBe(false);
    });
  }

  it("DOC-08: forja.json cambia (nuevo especialista) y .claude/ no", async () => {
    const root = await marcoSano();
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

  it("DOC-08: subagente que no está en forja.json", async () => {
    const root = await marcoSano();
    await write(
      root,
      ".claude/agents/fantasma.md",
      "---\nname: fantasma\ndescription: x\ntools: Read\n---\n",
    );
    expect(await checksOf(root)).toEqual(["DOC-08"]);
  });

  it("DOC-13: YAML roto, campo desconocido y tools omitido", async () => {
    const root = await marcoSano();
    await write(
      root,
      ".claude/agents/physics-dev.md",
      "---\nname: physics-dev\ndescription: [sin cerrar\n---\n",
    );
    await edit(root, ".claude/agents/levels-dev.md", (s) =>
      s
        .replace(/^tools: .*\n/m, "")
        .replace("model: inherit", "model: inherit\ncolour: red"),
    );
    const msgs = (await runDoctor(root)).findings
      .filter((f) => f.check === "DOC-13")
      .map((f) => f.message);
    expect(msgs.some((m) => m.startsWith("YAML inválido"))).toBe(true);
    expect(msgs).toContain(
      "campo desconocido «colour» (Claude Code lo ignora en silencio)",
    );
    expect(msgs.some((m) => m.startsWith("falta «tools»"))).toBe(true);
  });

  it("DOC-04 acepta evidencia válida y rechaza exit distinto de 0", async () => {
    expect(
      evidenceProblem(
        "  - Evidencia: `npm test` → exit 0 · 2026-12-03 · sha abc1234",
      ),
    ).toBeNull();
    expect(
      evidenceProblem(
        "  - Evidencia: revisión humana · 2026-12-03 · sha abc1234",
      ),
    ).toBeNull();
    expect(
      evidenceProblem(
        "  - Evidencia: `npm test` → exit 1 · 2026-12-03 · sha abc1234",
      ),
    ).toMatch(/exit 1/);
    expect(
      evidenceProblem(
        "  - Evidencia: `npm test` → exit 0 · 2026-13-40 · sha abc1234",
      ),
    ).toMatch(/fecha/);
    expect(evidenceProblem("  - Evidencia: hecho")).toMatch(/sha/);
  });

  it("DOC-06: release completo no da hallazgo; DOC-11: feature cerrada con veredicto, verde", async () => {
    const root = await marcoSano();
    await edit(
      root,
      "TASKS.md",
      (s) => `${s}| 2026-12-03 | ${"a".repeat(40)} | AUTORIZADO | ses-1 |\n`,
    );
    const d = "docs/specs/FEAT-0001-salto";
    await write(root, `${d}/SPEC.md`, "# s\n");
    await write(root, `${d}/PLAN.md`, "# p\n");
    await write(
      root,
      `${d}/TASKS.md`,
      "| Estado | ID |\n|---|---|\n| [x] | FT-01 | x | `npm test` → exit 0 · 2026-12-03 · sha abc1234 |\n",
    );
    await write(
      root,
      `${d}/VERIFICATION.md`,
      "# v\n\n## Veredicto\n\n<plantilla>\n",
    );
    expect(await checksOf(root)).toEqual(["DOC-11"]);
    await write(
      root,
      `${d}/VERIFICATION.md`,
      "# v\n\n## Veredicto\n\nAprobado: tests y QA en verde.\n",
    );
    expect(await checksOf(root)).toEqual([]);
  });

  it("CLI: código 1 en rojo, 0 en verde, --json estable", async () => {
    const root = await marcoSano();
    const out: string[] = [];
    const io = {
      out: (t: string) => out.push(t),
      err: () => {},
      interactive: false,
    };
    expect(await main(["doctor", root], io)).toBe(0);
    expect(out.join("")).toContain("Resultado: verde");
    await edit(root, "TASKS.md", (s) => s.replace("- [ ] T-01", "- [x] T-01"));
    out.length = 0;
    expect(await main(["doctor", root, "--json"], io)).toBe(1);
    const j = JSON.parse(out.join(""));
    expect(j).toMatchObject({ doctorVersion: 1, ok: false, errors: 1 });
    expect(j.findings[0]).toMatchObject({ check: "DOC-04", file: "TASKS.md" });
  });

  it("repo sin forja: DOC-01 indica cómo empezar", async () => {
    const root = await makeFixture(FIXTURES["node-simple"], { commit: true });
    roots.push(root);
    const r = await runDoctor(root);
    expect(r.findings).toEqual([
      {
        check: "DOC-01",
        severity: "error",
        file: "forja.json",
        message: "no existe; ejecuta forja adopt",
      },
    ]);
  });

  it("rendimiento: < 2 s con 5 000 archivos", async () => {
    const root = await marcoSano();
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

describe("doctor: más ramas", () => {
  const msgs = async (root: string, id: CheckId) =>
    (await runDoctor(root)).findings
      .filter((f) => f.check === id)
      .map((f) => f.message);

  it("DOC-01: JSON roto y esquema inválido", async () => {
    const root = await marcoSano();
    await write(root, "forja.json", "{ roto");
    expect((await msgs(root, "DOC-01"))[0]).toMatch(/JSON inválido/);
    await write(
      root,
      "forja.json",
      JSON.stringify({ framework: { version: "0.1.0" } }),
    );
    expect((await msgs(root, "DOC-01")).length).toBeGreaterThan(0);
  });

  it("DOC-05: allow prohibido en settings", async () => {
    const root = await marcoSano();
    await edit(root, ".claude/settings.json", (s) => {
      const j = JSON.parse(s);
      j.permissions.allow.push("Bash(git push origin main)", "Bash");
      return JSON.stringify(j, null, 2);
    });
    expect(await msgs(root, "DOC-05")).toEqual([
      "permiso demasiado amplio o prohibido en allow: Bash(git push origin main)",
      "permiso demasiado amplio o prohibido en allow: Bash",
    ]);
  });

  it("DOC-07: make, pnpm y sin package.json", async () => {
    const root = await marcoSano();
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
      "commands.build «pnpm compile»: package.json no tiene el script «compile»",
      "commands.lint «make lint && npm run lint»: el Makefile no tiene el target «lint»",
    ]);
    await rm(p(root, "package.json"));
    await rm(p(root, "Makefile"));
    expect(await msgs(root, "DOC-07")).toContain(
      "commands.test «make test»: no hay Makefile",
    );
  });

  it("DOC-08: settings sin hook ni reglas, archivo ausente y bloque de CLAUDE.md desincronizado", async () => {
    const root = await marcoSano();
    await write(
      root,
      ".claude/settings.json",
      JSON.stringify({ permissions: { allow: [] } }),
    );
    await rm(p(root, ".claude/skills/qa/SKILL.md"));
    // forja.json cambia (sin Context7 → con Context7): el bloque de CLAUDE.md sigue como en la base.
    await edit(root, "forja.json", (s) => {
      const m = JSON.parse(s);
      m.tools = { optional: ["context7"] };
      return JSON.stringify(m, null, 2);
    });
    const m = await msgs(root, "DOC-08");
    expect(m).toContain("falta el hook PreToolUse de forja-guard");
    expect(
      m.some((x) => x.startsWith("faltan reglas en permissions.deny")),
    ).toBe(true);
    expect(m).toContain("falta; ejecuta forja adopt para regenerarlo");
  });

  it("DOC-08: núcleo igual a la base pero forja.json distinto → regenerar", async () => {
    const root = await marcoSano();
    await edit(root, "forja.json", (s) => {
      const m = JSON.parse(s);
      m.commands.test = "npm run lint";
      return JSON.stringify(m, null, 2);
    });
    const m = await msgs(root, "DOC-08");
    expect(m.some((x) => x.startsWith("no coincide con forja.json"))).toBe(
      true,
    );
  });

  it("DOC-08: sin .forja/context.json lo indica", async () => {
    const root = await marcoSano();
    await rm(p(root, CONTEXT_PATH));
    expect(
      (await msgs(root, "DOC-08")).some((x) =>
        x.includes("falta .forja/context.json"),
      ),
    ).toBe(true);
  });

  it("DOC-13: skill con agent inexistente, sin frontmatter y name distinto", async () => {
    const root = await marcoSano();
    await edit(root, ".claude/skills/qa/SKILL.md", (s) =>
      s.replace("agent: qa-reviewer", "agent: nadie"),
    );
    await write(root, ".claude/skills/suelta/SKILL.md", "sin frontmatter\n");
    await write(
      root,
      ".claude/skills/otra/SKILL.md",
      "---\nname: distinta\ndescription: x\n---\n",
    );
    await write(root, ".claude/skills/lista/SKILL.md", "---\n- a\n---\n");
    const m = await msgs(root, "DOC-13");
    expect(m).toContain("agent «nadie» no existe en .claude/agents/");
    expect(m.some((x) => x.startsWith("falta el frontmatter"))).toBe(true);
    expect(m).toContain("name «distinta» no coincide con «otra»");
    expect(m).toContain("el frontmatter no es un mapa clave: valor");
  });

  it("DOC-03: duplicados y FEAT inexistente; DOC-04: evidencia mal formada; DOC-06: veredicto y sesión", async () => {
    const root = await marcoSano();
    await edit(root, "SPEC.md", (s) =>
      s.replace("| RNF-90 |", "| RNF-90 | x | P0 |\n| RNF-90 |"),
    );
    await edit(root, "TASKS.md", (s) =>
      s.replace(
        "## Releases",
        "- [ ] T-01 Repetida (FEAT-0042) · P1\n  - Evidencia: `npm test` → exit 2 · 2026-12-03 · sha abc1234\n\n## Releases",
      ),
    );
    await edit(
      root,
      "TASKS.md",
      (s) => `${s}| 2026-12-03 | ${"b".repeat(40)} | quizás |  |\n`,
    );
    const r = await runDoctor(root);
    const by = (id: CheckId) =>
      r.findings.filter((f) => f.check === id).map((f) => f.message);
    expect(by("DOC-03")).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^RNF-90 duplicado/),
        expect.stringMatching(/^T-01 duplicada/),
        "T-01 cita FEAT-0042, que no existe en docs/specs/",
      ]),
    );
    expect(by("DOC-04")).toEqual([
      "T-01: evidencia inválida (el comando terminó con exit 2)",
    ]);
    expect(by("DOC-06")).toEqual([
      "release sin veredicto válido: «quizás»",
      "release sin sesión del auditor",
    ]);
  });

  it("formato: avisos en verde y check que falla se informa", async () => {
    const { formatDoctor } = await import("../src/doctor/index.js");
    const text = formatDoctor({
      doctorVersion: 1,
      ok: true,
      errors: 0,
      warnings: 1,
      findings: [
        {
          check: "DOC-12",
          severity: "aviso",
          file: "a.env",
          line: 2,
          message: "posible secreto",
        },
      ],
    });
    expect(text).toContain("! DOC-12");
    expect(text).toContain("a.env:2  posible secreto");
    expect(text).toContain("Resultado: verde (1 aviso)");
    const root = await marcoSano();
    await write(root, ".claude/agents/x.md", "---\nname: x\n---\n");
    await rm(p(root, ".claude/agents/x.md"));
    expect((await runDoctor(root)).ok).toBe(true);
  });
});

describe("doctor: tareas en tabla, rangos y línea base", () => {
  it("tareas en tabla con rangos de RF cuentan como trazabilidad", async () => {
    const { citedIds, parseTasks } = await import("../src/doctor/trace.js");
    expect(citedIds("RF-01–05, RNF-01 y RF-07-RF-08 · FEAT-0002")).toEqual(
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
      "| Estado | Tarea |\n|---|---|\n| [x] | T-04 Salto | T-03 | RF-03, RF-04 | ok |\n",
    );
    expect(t[0]).toMatchObject({ id: "T-04", done: true, row: true });
  });

  it("RF definido solo en la spec de una feature: aviso", async () => {
    const root = await marcoSano();
    await write(
      root,
      "docs/specs/FEAT-0005-campana/SPEC.md",
      "| ID | P | Req |\n|---|---|---|\n| **RF-19** | P0 | Historia |\n",
    );
    for (const f of ["PLAN.md", "TASKS.md", "VERIFICATION.md"])
      await write(root, `docs/specs/FEAT-0005-campana/${f}`, "# x\n");
    await edit(root, "TASKS.md", (s) =>
      s.replace(
        "## Releases",
        "- [ ] T-02 Selector (RF-19, RF-99) · P1\n\n## Releases",
      ),
    );
    const f = (await runDoctor(root)).findings.filter(
      (x) => x.check === "DOC-03",
    );
    expect(f).toEqual([
      expect.objectContaining({
        severity: "aviso",
        message:
          "T-02 cita RF-19, definido en FEAT-0005 pero no registrado en SPEC.md",
      }),
      expect.objectContaining({
        severity: "error",
        message: "T-02 cita RF-99, que no está definido en SPEC.md",
      }),
    ]);
  });

  it("lo cerrado antes de adoptar es aviso; lo cerrado después, error; la base no se recalcula", async () => {
    const { runAdopt } = await import("../src/commands/adopt.js");
    const files = {
      ...FIXTURES["node-simple"],
      "SPEC.md":
        "# S\n\n| ID | P | Req |\n|---|---|---|\n| RF-01 | P0 | Salto |\n",
      "TASKS.md":
        "# T\n\n| Estado | Tarea | Req |\n|---|---|---|\n| [x] | T-01 Salto | RF-01 | hecho |\n| [ ] | T-02 Otro | RF-01 | |\n",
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
    expect(t01).toMatchObject({ check: "DOC-04", severity: "aviso" });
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
      "cierra T-02",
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
