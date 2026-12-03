import { execFileSync } from "node:child_process";
import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { generateClaudeCode } from "../src/adapters/claude-code.js";
import type { ForjaManifest } from "../src/core/manifest.js";
import { hashTree } from "../src/core/tree-hash.js";
import { UnapprovedPlanError } from "../src/core/writer.js";
import { coreRoleDefaults } from "../src/core-content/index.js";
import { blocksOf, parseDocument } from "../src/merge/blocks.js";
import { ApplyError, applyPlan } from "../src/plan/apply.js";
import {
  buildPlan,
  planDiff,
  planMarkdown,
  planSummary,
} from "../src/plan/plan.js";
import { FIXTURES, type FileMap, makeFixture } from "./helpers/fixtures.js";

const commands = { test: "npm test", build: "npm run build" };
const manifest: ForjaManifest = {
  framework: { version: "0.1.0", language: "es" },
  project: { name: "demo", domain: "demo de Forja" },
  stack: { languages: ["typescript"], packageManager: "npm" },
  commands,
  roles: Object.entries(coreRoleDefaults(commands)).map(
    ([id, permissions]) => ({
      id,
      kind: "core" as const,
      description: id,
      permissions,
    }),
  ),
  runtimes: ["claude-code"],
};
const generated = await generateClaudeCode(manifest, { today: "2026-12-02" });
const state = [
  { path: ".forja/diagnostico.json", content: '{"diagnosticoVersion":1}\n' },
];

const roots: string[] = [];
afterEach(async () => {
  for (const r of roots.splice(0))
    await rm(r, { recursive: true, force: true });
});
async function repo(files: FileMap): Promise<string> {
  const r = await makeFixture(files, { commit: true });
  roots.push(r);
  return r;
}
const git = (root: string, args: string[]) =>
  execFileSync("git", ["-C", root, ...args], { encoding: "utf8" }).trim();
const read = (root: string, rel: string) =>
  readFile(path.join(root, ...rel.split("/")), "utf8");

describe("plan (T-16)", () => {
  it("repo vacío: todo se crea, incluida la copia base y el diagnóstico", async () => {
    const root = await repo({ "README.md": "# demo\n" });
    const before = await hashTree(root);
    const plan = await buildPlan(root, generated, state);
    expect(await hashTree(root)).toBe(before);
    expect(plan.conflicts).toEqual([]);
    expect(planSummary(plan)).toEqual({
      create: generated.length,
      merge: 0,
      respect: 0,
    });
    expect(plan.entries.some((e) => e.path === ".forja/base/AGENTS.md")).toBe(
      true,
    );
    expect(plan.entries.some((e) => e.path === ".forja/base/SPEC.md")).toBe(
      false,
    );
    expect(plan.entries.some((e) => e.path === ".forja/diagnostico.json")).toBe(
      true,
    );
  });

  it("archivos previos: CLAUDE.md como legado, settings fusionado, agente propio respetado", async () => {
    const root = await repo({
      "CLAUDE.md": "# Reglas del equipo\n\nUsar pnpm.\n",
      ".claude/settings.json": JSON.stringify({
        permissions: { allow: ["Bash(make dev)"] },
      }),
      ".claude/agents/qa-reviewer.md":
        "---\nname: qa-reviewer\ndescription: mío\n---\nmío\n",
      "SPEC.md": "# Mi spec\n",
    });
    const plan = await buildPlan(root, generated);
    const e = (p: string) => plan.entries.find((x) => x.path === p);
    expect(e("CLAUDE.md")).toMatchObject({
      action: "merge",
      note: expect.stringMatching(/legado/),
    });
    expect(e("CLAUDE.md")?.content.startsWith("@AGENTS.md\n")).toBe(true);
    expect(
      blocksOf(parseDocument(e("CLAUDE.md")?.content ?? "")).find(
        (b) => b.id === "legado",
      )?.content,
    ).toBe("# Reglas del equipo\n\nUsar pnpm.\n");
    expect(
      JSON.parse(e(".claude/settings.json")?.content ?? "{}").permissions
        .allow[0],
    ).toBe("Bash(make dev)");
    expect(e(".claude/agents/qa-reviewer.md")?.action).toBe("respect");
    expect(e("SPEC.md")?.action).toBe("respect");
    expect(plan.conflicts.map((c) => c.path)).toEqual([
      ".claude/agents/qa-reviewer.md",
    ]);
  });

  it("el hash cambia si cambia cualquier byte generado", async () => {
    const root = await repo({ "a.txt": "" });
    const a = await buildPlan(root, generated);
    const tweaked = generated.map((g) =>
      g.path === "AGENTS.md" ? { ...g, content: `${g.content} ` } : g,
    );
    expect((await buildPlan(root, tweaked)).hash).not.toBe(a.hash);
    expect((await buildPlan(root, generated)).hash).toBe(a.hash);
  });

  it("forja-plan.md y diff legibles", async () => {
    const root = await repo({ "CLAUDE.md": "previo\n" });
    const plan = await buildPlan(root, generated);
    const md = planMarkdown(plan, "demo");
    expect(md).toContain(`Hash del plan: \`${plan.hash}\``);
    expect(md).toContain("| `CLAUDE.md` | fusionar | markers |");
    expect(md).toContain("Nada se escribe hasta que apruebes");
    const diff = planDiff(plan);
    expect(diff).toContain("--- a/CLAUDE.md");
    expect(diff).toContain("--- /dev/null");
    expect(diff).not.toContain(".forja/base/");
  });
});

describe("escritura (T-17)", () => {
  it("aplica en rama propia, sin commits, y la segunda vez no cambia nada", async () => {
    const root = await repo({ "README.md": "# demo\n" });
    const head = git(root, ["rev-parse", "HEAD"]);
    const plan = await buildPlan(root, generated, state);
    const r = await applyPlan(root, plan, {
      approvedHash: plan.hash,
      branch: "forja/adopt",
    });
    expect(r.branch).toBe("forja/adopt");
    expect(git(root, ["branch", "--show-current"])).toBe("forja/adopt");
    expect(git(root, ["rev-parse", "HEAD"])).toBe(head);
    expect(r.written).toContain("AGENTS.md");
    expect(await read(root, "README.md")).toBe("# demo\n");
    expect((await read(root, "CLAUDE.md")).startsWith("@AGENTS.md")).toBe(true);

    const again = await buildPlan(root, generated, state);
    expect(again.entries.filter((e) => e.action !== "respect")).toEqual([]);
    expect(again.conflicts).toEqual([]);
  });

  it("sin el hash aprobado no escribe nada", async () => {
    const root = await repo({ "a.txt": "" });
    const before = await hashTree(root);
    const plan = await buildPlan(root, generated);
    await expect(
      applyPlan(root, plan, {
        approvedHash: "0".repeat(64),
        branch: "forja/adopt",
      }),
    ).rejects.toThrow(UnapprovedPlanError);
    expect(await hashTree(root)).toBe(before);
    expect(git(root, ["branch", "--show-current"])).toBe("main");
  });

  it("aborta si hay cambios sin commit en archivos que tocaría", async () => {
    const root = await repo({ "CLAUDE.md": "previo\n" });
    await writeFile(path.join(root, "CLAUDE.md"), "editado sin commit\n");
    const plan = await buildPlan(root, generated);
    await expect(
      applyPlan(root, plan, {
        approvedHash: plan.hash,
        branch: "forja/adopt",
        allowDirty: true,
      }),
    ).rejects.toThrow(/CLAUDE.md/);
  });

  it("otros cambios sin commit: aborta salvo --allow-dirty, y no los toca", async () => {
    const root = await repo({ "src/a.ts": "1\n" });
    await writeFile(path.join(root, "src", "a.ts"), "2\n");
    const plan = await buildPlan(root, generated);
    await expect(
      applyPlan(root, plan, { approvedHash: plan.hash, branch: "forja/adopt" }),
    ).rejects.toThrow(ApplyError);
    await applyPlan(root, plan, {
      approvedHash: plan.hash,
      branch: "forja/adopt",
      allowDirty: true,
    });
    expect(await read(root, "src/a.ts")).toBe("2\n");
  });

  it("la rama ya existe: error", async () => {
    const root = await repo({ "a.txt": "" });
    git(root, ["branch", "forja/adopt"]);
    const plan = await buildPlan(root, generated);
    await expect(
      applyPlan(root, plan, { approvedHash: plan.hash, branch: "forja/adopt" }),
    ).rejects.toThrow(/ya existe/);
  });

  it("sin git: error", async () => {
    const root = await makeFixture(FIXTURES.vacio);
    roots.push(root);
    const plan = await buildPlan(root, generated);
    await expect(
      applyPlan(root, plan, { approvedHash: plan.hash, branch: null }),
    ).rejects.toThrow(/repositorio git/);
  });

  it("archivo del núcleo editado tras adoptar: conflicto y se conserva", async () => {
    const root = await repo({ "a.txt": "" });
    const plan = await buildPlan(root, generated);
    await applyPlan(root, plan, {
      approvedHash: plan.hash,
      branch: "forja/adopt",
    });
    await writeFile(
      path.join(root, ".claude", "agents", "architect.md"),
      "mi versión\n",
    );
    const newer = generated.map((g) =>
      g.path === ".claude/agents/architect.md"
        ? { ...g, content: `${g.content}\nnuevo\n` }
        : g,
    );
    const next = await buildPlan(root, newer);
    expect(
      next.entries.find((e) => e.path === ".claude/agents/architect.md")
        ?.action,
    ).toBe("respect");
    expect(next.conflicts[0]?.message).toMatch(/editado a mano/);
  });

  it("archivo del núcleo sin editar: se actualiza", async () => {
    const root = await repo({ "a.txt": "" });
    const plan = await buildPlan(root, generated);
    await applyPlan(root, plan, {
      approvedHash: plan.hash,
      branch: "forja/adopt",
    });
    const newer = generated.map((g) =>
      g.path === ".claude/agents/architect.md"
        ? { ...g, content: `${g.content}\nnuevo\n` }
        : g,
    );
    const next = await buildPlan(root, newer);
    expect(
      next.entries.find((e) => e.path === ".claude/agents/architect.md"),
    ).toMatchObject({
      action: "merge",
      note: "actualización del núcleo",
    });
  });
});
