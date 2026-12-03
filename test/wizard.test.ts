import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runAdopt } from "../src/commands/adopt.js";
import { validateManifest } from "../src/core/manifest.js";
import { hashTree } from "../src/core/tree-hash.js";
import { coreRoleDefaults } from "../src/core-content/index.js";
import { main } from "../src/main.js";
import { answersToManifest } from "../src/wizard/answers.js";
import { readmeSummary } from "../src/wizard/interview.js";
import { ScriptedPrompter } from "../src/wizard/prompter.js";
import { suggestSpecialists, toId } from "../src/wizard/suggest.js";
import { FIXTURES, type FileMap, makeFixture } from "./helpers/fixtures.js";

const roots: string[] = [];
afterEach(async () => {
  for (const r of roots.splice(0))
    await rm(r, { recursive: true, force: true });
});
async function repo(
  files: FileMap,
  opts: { git?: boolean; commit?: boolean } = { commit: true },
) {
  const r = await makeFixture(files, opts);
  roots.push(r);
  return r;
}
const git = (root: string, args: string[]) =>
  execFileSync("git", ["-C", root, ...args], { encoding: "utf8" }).trim();
const read = (root: string, rel: string) =>
  readFile(path.join(root, ...rel.split("/")), "utf8");

function io() {
  const out: string[] = [];
  const err: string[] = [];
  return {
    out,
    err,
    o: (t: string) => out.push(t),
    e: (t: string) => err.push(t),
  };
}

async function wizard(
  root: string,
  p: ScriptedPrompter,
  mode: "init" | "adopt" | null = null,
) {
  const b = io();
  const code = await runAdopt({
    root,
    mode,
    branch: "forja/adopt",
    interactive: true,
    prompter: p,
    out: b.o,
    err: b.e,
    today: "2026-12-03",
    installedTools: [],
  });
  return { code, ...b };
}

describe("sugerencia de especialistas (T-20)", () => {
  it("un especialista por área, sin solapes ni ids del núcleo", () => {
    const s = suggestSpecialists(
      [
        "src/physics/a.ts",
        "src/physics/b.ts",
        "src/levels/x.ts",
        "src/main.ts",
        "test/physics/a.test.ts",
      ],
      "npm test",
    );
    expect(s.map((x) => x.id)).toEqual(["levels-dev", "physics-dev"]);
    expect(s.find((x) => x.id === "physics-dev")?.write).toEqual([
      "src/physics/**",
      "test/physics/**",
    ]);
    expect(s[0]?.bash).toEqual(["npm test", "npm test *"]);
  });

  it("monorepo: un especialista por paquete; el manifiesto resultante es válido", () => {
    const s = suggestSpecialists(
      ["packages/a/index.js", "packages/b/x.js"],
      null,
    );
    expect(s.map((x) => x.id)).toEqual(["a-dev", "b-dev"]);
    const { manifest } = answersToManifest(
      {
        answersVersion: 1,
        runtime: "claude-code",
        mode: "adopt",
        domain: "x",
        specialists: s,
      },
      null,
      "/tmp/mono",
      "2026-12-03",
    );
    const v = validateManifest(manifest, coreRoleDefaults(manifest.commands));
    expect(v.ok ? [] : v.issues).toEqual([]);
  });

  it("toId normaliza nombres", () => {
    expect(toId("Diseño de Niveles")).toBe("diseno-de-niveles");
    expect(toId("3d")).toBe("m-3d");
  });

  it("resumen del README ignora títulos e insignias", () => {
    expect(
      readmeSummary("# Título\n\n[![ci](x)](y)\n\nUna tienda de café.\n"),
    ).toBe("Una tienda de café.");
    expect(readmeSummary(null)).toBe("");
  });
});

describe("asistente interactivo (T-19, T-21)", () => {
  it("adopt de punta a punta: runtime primero, plan, aprobación y escritura en rama", async () => {
    const root = await repo({
      ...FIXTURES["node-simple"],
      "README.md": "# Juego\n\nUn juego de plataformas.\n",
    });
    const head = git(root, ["rev-parse", "HEAD"]);
    const p = new ScriptedPrompter({ approve: "apply" });
    const r = await wizard(root, p);
    expect(r.err).toEqual([]);
    expect(r.code).toBe(0);
    expect(p.asked[0]).toBe("Q-00");
    expect(p.asked[1]).toBe("Q-01");
    expect(p.asked).toContain("Q-08");
    expect(p.asked).not.toContain("Q-06"); // usuarios solo en init
    expect(git(root, ["branch", "--show-current"])).toBe("forja/adopt");
    expect(git(root, ["rev-parse", "HEAD"])).toBe(head);

    const m = JSON.parse(await read(root, "forja.json"));
    expect(m.project).toEqual({
      name: "juego",
      domain: "Un juego de plataformas.",
    });
    expect(m.commands).toEqual({
      test: "npm test",
      build: "npm run build",
      lint: "npm run lint",
      audit: "npm audit --audit-level=high",
    });
    expect(m.roles.map((x: { id: string }) => x.id)).toContain("physics-dev");
    expect(await read(root, ".claude/agents/physics-dev.md")).toContain(
      "name: physics-dev",
    );
    expect(
      JSON.parse(await read(root, ".forja/diagnostico.json"))
        .diagnosticoVersion,
    ).toBe(1);
    // RNF-14: con todo detectado, pocas preguntas.
    expect(p.asked.length).toBeLessThanOrEqual(10);
  });

  it("init en directorio vacío crea git y escribe en la rama actual", async () => {
    const root = await repo({}, { git: false });
    const p = new ScriptedPrompter({
      "Q-05": "Agenda de citas para clínicas",
      "Q-06": "recepción; médicos",
      approve: "apply",
    });
    const r = await wizard(root, p);
    expect(r.code).toBe(0);
    expect(p.asked.slice(0, 3)).toEqual(["Q-00", "Q-01", "Q-02"]);
    expect(git(root, ["branch", "--show-current"])).toBe("main");
    const m = JSON.parse(await read(root, "forja.json"));
    expect(m.commands.test).toBe("npm test");
    expect(await read(root, "SPEC.md")).toContain("recepción");
  });

  it("cancelar en cualquier pregunta no escribe nada", async () => {
    const root = await repo(FIXTURES["node-simple"]);
    const before = await hashTree(root);
    for (const at of ["Q-00", "Q-05", "Q-08", "approve"]) {
      const r = await wizard(root, new ScriptedPrompter({}, { cancelAt: at }));
      expect(r.code).toBe(2);
      expect(await hashTree(root)).toBe(before);
    }
    const r = await wizard(root, new ScriptedPrompter({ approve: "cancel" }));
    expect(r.code).toBe(2);
    expect(await hashTree(root)).toBe(before);
  });

  it("ver diff y editar respuestas antes de aprobar", async () => {
    const root = await repo(FIXTURES["node-simple"]);
    const p = new ScriptedPrompter(
      {
        approve: ["diff", "edit", "apply"],
        "Q-05": ["primera", "segunda versión"],
      },
      { sequences: ["approve", "Q-05"] },
    );
    const r = await wizard(root, p);
    expect(r.code).toBe(0);
    expect(r.out.join("")).toContain("+++ b/AGENTS.md");
    expect(JSON.parse(await read(root, "forja.json")).project.domain).toBe(
      "segunda versión",
    );
  });

  it("cambios sin commit: Q-14 cancela por defecto", async () => {
    const root = await repo(FIXTURES["node-simple"]);
    await writeFile(path.join(root, "src", "main.ts"), "cambio\n");
    const before = await hashTree(root);
    const p = new ScriptedPrompter({});
    const r = await wizard(root, p);
    expect(p.asked).toContain("Q-14");
    expect(r.code).toBe(2);
    expect(await hashTree(root)).toBe(before);
  });

  it("init en directorio con archivos: error de uso", async () => {
    const root = await repo({ "a.txt": "x" });
    const r = await wizard(root, new ScriptedPrompter({}), "init");
    expect(r.code).toBe(2);
    expect(r.err.join("")).toMatch(/forja adopt/);
  });
});

describe("modo no interactivo (T-22)", () => {
  it("sin TTY ni --answers: error con los campos obligatorios", async () => {
    const root = await repo(FIXTURES["node-simple"]);
    const b = io();
    const code = await main(["adopt"], {
      out: b.o,
      err: b.e,
      interactive: false,
    });
    expect(code).toBe(2);
    expect(b.err.join("")).toMatch(/--answers/);
    void root;
  });

  it("--answers muestra el plan; --approve con el hash escribe; hash viejo no", async () => {
    const root = await repo(FIXTURES["node-simple"]);
    const dir = await mkdtemp(path.join(tmpdir(), "forja-ans-"));
    roots.push(dir);
    const file = path.join(dir, "answers.json");
    await writeFile(
      file,
      JSON.stringify({
        answersVersion: 1,
        runtime: "claude-code",
        mode: "adopt",
        domain: "juego de plataformas",
      }),
    );
    const cwd = process.cwd();
    process.chdir(root);
    try {
      const before = await hashTree(root);
      const a = io();
      expect(
        await main(["adopt", "--answers", file], {
          out: a.o,
          err: a.e,
          interactive: false,
        }),
      ).toBe(0);
      expect(a.err).toEqual([]);
      const hash = /--approve ([0-9a-f]{64})/.exec(a.out.join(""))?.[1];
      expect(hash).toBeDefined();
      expect(await hashTree(root)).toBe(before);

      const bad = io();
      expect(
        await main(["adopt", "--answers", file, "--approve", "f".repeat(64)], {
          out: bad.o,
          err: bad.e,
          interactive: false,
        }),
      ).toBe(2);
      expect(await hashTree(root)).toBe(before);

      const ok = io();
      expect(
        await main(["adopt", "--answers", file, "--approve", hash as string], {
          out: ok.o,
          err: ok.e,
          interactive: false,
        }),
      ).toBe(0);
      expect(git(root, ["branch", "--show-current"])).toBe("forja/adopt");
      expect(JSON.parse(await read(root, "forja.json")).project.domain).toBe(
        "juego de plataformas",
      );
    } finally {
      process.chdir(cwd);
    }
  });

  it("opencode todavía no", async () => {
    const root = await repo(FIXTURES["node-simple"]);
    const dir = await mkdtemp(path.join(tmpdir(), "forja-ans-"));
    roots.push(dir);
    const file = path.join(dir, "a.json");
    await writeFile(
      file,
      JSON.stringify({
        answersVersion: 1,
        runtime: "opencode",
        mode: "adopt",
        domain: "x",
      }),
    );
    const b = io();
    const code = await runAdopt({
      root,
      mode: "adopt",
      answers: file,
      branch: "forja/adopt",
      interactive: false,
      prompter: null,
      out: b.o,
      err: b.e,
    });
    expect(code).toBe(2);
    expect(b.err.join("")).toMatch(/MVP-2/);
  });
});
