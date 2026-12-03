import { execFileSync } from "node:child_process";
import { rm } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { generateClaudeCode } from "../src/adapters/claude-code.js";
import { hashTree } from "../src/core/tree-hash.js";
import { diagnose } from "../src/diagnose/index.js";
import { runDoctor } from "../src/doctor/index.js";
import { applyPlan } from "../src/plan/apply.js";
import { buildPlan } from "../src/plan/plan.js";
import {
  type Answers,
  answersToManifest,
  CONTEXT_PATH,
  stringifyContext,
} from "../src/wizard/answers.js";
import { FIXTURES, type FileMap, makeFixture } from "./helpers/fixtures.js";

const answers: Answers = {
  answersVersion: 1,
  runtime: "claude-code",
  mode: "adopt",
  projectName: "juego",
  domain: "Juego de plataformas en el navegador",
  users: ["jugadores casuales"],
  priorities: { P0: ["salto", "niveles"] },
  criticalRules: [
    "Sin red en tiempo de ejecución",
    "Arte original o con licencia",
  ],
  specialists: [
    {
      id: "physics-dev",
      description: "Física",
      write: ["src/physics/**"],
      bash: ["npm test", "npm test *"],
    },
    { id: "levels-dev", description: "Niveles", write: ["src/levels/**"] },
  ],
  releaseTarget: "github-pages",
  optionalTools: ["codegraph", "context7", "mempalace", "rtk"],
};

const roots: string[] = [];
afterEach(async () => {
  for (const r of roots.splice(0))
    await rm(r, { recursive: true, force: true });
});

describe("golden files (RNF-01)", () => {
  it("salida del adaptador Claude Code byte a byte", async () => {
    const { manifest, extras } = answersToManifest(
      answers,
      null,
      "/x/juego",
      "2026-12-03",
    );
    const files = await generateClaudeCode(manifest, extras);
    expect(
      files.map((f) => `${f.ownership.padEnd(8)} ${f.path}`).join("\n"),
    ).toMatchSnapshot();
    for (const f of files) {
      await expect(f.content).toMatchFileSnapshot(
        path.join("golden", "claude-code", `${f.path}.golden`),
      );
    }
  });
});

const CON_OPENCODE: FileMap = {
  ...FIXTURES["node-simple"],
  "opencode.json": '{ "default_agent": "orchestrator" }\n',
  ".opencode/agents/orchestrator.md": "---\ndescription: orq\n---\nmío\n",
};
const CON_DOT_CLAUDE: FileMap = {
  ...FIXTURES["node-simple"],
  ".claude/settings.json": `${JSON.stringify({ permissions: { allow: ["Bash(make dev)"] }, model: "opus" }, null, 2)}\n`,
  ".claude/agents/mi-agente.md":
    "---\nname: mi-agente\ndescription: mío\ntools: Read\n---\nmío\n",
  ".claude/commands/deploy.md": "despliega\n",
};

describe("invariantes (RNF-02, RNF-04)", () => {
  for (const [name, files] of [
    ["con-opencode", CON_OPENCODE],
    ["con-dot-claude", CON_DOT_CLAUDE],
    ["con-claude-md", FIXTURES["con-claude-md"]],
    ["con-agents-md", FIXTURES["con-agents-md"]],
    ["monorepo", FIXTURES.monorepo],
  ] as Array<[string, FileMap]>) {
    it(`${name}: diagnose/plan/doctor no escriben; adopt no altera archivos previos fuera de bloques; segunda vez sin cambios`, async () => {
      const root = await makeFixture(files, { commit: true });
      roots.push(root);
      const h0 = await hashTree(root);
      const diag = await diagnose(root);
      const { manifest, extras } = answersToManifest(
        { ...answers, specialists: [] },
        diag,
        root,
        "2026-12-03",
      );
      const generated = await generateClaudeCode(manifest, extras);
      const state = [{ path: CONTEXT_PATH, content: stringifyContext(extras) }];
      const plan = await buildPlan(root, generated, state);
      await runDoctor(root);
      expect(await hashTree(root)).toBe(h0);

      await applyPlan(root, plan, {
        approvedHash: plan.hash,
        branch: "forja/adopt",
      });
      // Archivos previos: solo cambian los que el plan fusiona, y conservan su contenido.
      const changed = execFileSync("git", ["-C", root, "diff", "--name-only"], {
        encoding: "utf8",
      })
        .trim()
        .split("\n")
        .filter(Boolean);
      const merged = plan.entries
        .filter((e) => e.action === "merge")
        .map((e) => e.path);
      expect(changed.every((c) => merged.includes(c))).toBe(true);
      for (const c of changed) {
        const before = files[c] ?? "";
        const after = plan.entries.find((e) => e.path === c)?.content ?? "";
        if (c.endsWith(".json")) {
          const b = JSON.parse(before);
          const a = JSON.parse(after);
          for (const k of Object.keys(b))
            if (k !== "permissions") expect(a[k]).toEqual(b[k]);
          for (const r of b.permissions?.allow ?? [])
            expect(a.permissions.allow).toContain(r);
        } else {
          expect(after).toContain(before.trimEnd());
        }
      }
      for (const f of Object.keys(files).filter(
        (f) => f.startsWith(".opencode/") || f === "opencode.json",
      )) {
        expect(changed).not.toContain(f);
      }

      const again = await buildPlan(root, generated, state);
      expect(again.entries.filter((e) => e.action !== "respect")).toEqual([]);
    });
  }
});
