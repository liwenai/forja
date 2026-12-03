import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parse } from "yaml";
import { installSkill, SKILL_SOURCE } from "../src/commands/skill.js";

const dirs: string[] = [];
afterEach(async () => {
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});
const tmp = async () => {
  const d = await mkdtemp(path.join(tmpdir(), "forja-skill-"));
  dirs.push(d);
  return d;
};

describe("skill /forja (T-27)", () => {
  it("valid frontmatter, no automatic invocation and no Write", async () => {
    const text = await readFile(SKILL_SOURCE, "utf8");
    const fm = parse(/^---\n([\s\S]*?)\n---/.exec(text)?.[1] ?? "");
    expect(fm.name).toBe("forja");
    expect(fm["disable-model-invocation"]).toBe(true);
    expect(fm["allowed-tools"]).not.toMatch(
      /\bWrite\b|\bEdit\b|forja adopt|forja init/,
    );
    expect(text).toContain("--approve");
    expect(text).toContain("Do not use `npx forja`");
  });

  it("installs for the user or the project; does not overwrite another version without --force", async () => {
    const home = await tmp();
    const out: string[] = [];
    const io = {
      out: (t: string) => out.push(t),
      err: (t: string) => out.push(t),
    };
    expect(
      await installSkill({
        project: false,
        force: false,
        cwd: "/no",
        home,
        ...io,
      }),
    ).toBe(0);
    const target = path.join(home, ".claude", "skills", "forja", "SKILL.md");
    expect(await readFile(target, "utf8")).toBe(
      await readFile(SKILL_SOURCE, "utf8"),
    );
    expect(
      await installSkill({
        project: false,
        force: false,
        cwd: "/no",
        home,
        ...io,
      }),
    ).toBe(0);
    expect(out.join("")).toContain("already installed");
    await writeFile(target, "mine\n");
    expect(
      await installSkill({
        project: false,
        force: false,
        cwd: "/no",
        home,
        ...io,
      }),
    ).toBe(2);
    expect(await readFile(target, "utf8")).toBe("mine\n");
    expect(
      await installSkill({
        project: false,
        force: true,
        cwd: "/no",
        home,
        ...io,
      }),
    ).toBe(0);
    const proj = await tmp();
    expect(
      await installSkill({ project: true, force: false, cwd: proj, ...io }),
    ).toBe(0);
    await readFile(
      path.join(proj, ".claude", "skills", "forja", "SKILL.md"),
      "utf8",
    );
  });
});
