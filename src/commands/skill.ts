import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ExitCode } from "../core/exit-codes.js";

export const SKILL_SOURCE = fileURLToPath(
  new URL("../../templates/skills/forja/SKILL.md", import.meta.url),
);

/**
 * `forja skill install`: copies the /forja skill (T-27) to `~/.claude/skills/forja/` or, with `--project`,
 * to `.claude/skills/forja/` in the current directory. Does not overwrite a different version without `--force`.
 */
export async function installSkill(opts: {
  project: boolean;
  force: boolean;
  cwd: string;
  home?: string;
  out: (t: string) => void;
  err: (t: string) => void;
}): Promise<number> {
  const base = opts.project ? opts.cwd : (opts.home ?? homedir());
  const target = path.join(base, ".claude", "skills", "forja", "SKILL.md");
  const content = await readFile(SKILL_SOURCE, "utf8");
  let existing: string | null = null;
  try {
    existing = await readFile(target, "utf8");
  } catch {
    /* missing */
  }
  if (existing === content) {
    opts.out(`The /forja skill is already installed at ${target}\n`);
    return ExitCode.Ok;
  }
  if (existing !== null && !opts.force) {
    opts.err(
      `forja: ${target} exists with different content; use --force to replace it\n`,
    );
    return ExitCode.Usage;
  }
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, content);
  opts.out(
    `/forja skill installed at ${target}\nOpen Claude Code and type /forja to adopt the framework through an interview.\n`,
  );
  return ExitCode.Ok;
}
