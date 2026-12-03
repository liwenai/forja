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
