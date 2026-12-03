import { mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ExitCode } from "../core/exit-codes.js";

export const SKILL_SOURCE = fileURLToPath(
  new URL("../../templates/skills/forja/SKILL.md", import.meta.url),
);

/**
 * `forja skill install`: copia la skill /forja (T-27) a `~/.claude/skills/forja/` o, con `--project`,
 * a `.claude/skills/forja/` del directorio actual. No sobrescribe una versión distinta sin `--force`.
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
    /* no existe */
  }
  if (existing === content) {
    opts.out(`La skill /forja ya está instalada en ${target}\n`);
    return ExitCode.Ok;
  }
  if (existing !== null && !opts.force) {
    opts.err(
      `forja: ${target} existe con otro contenido; usa --force para reemplazarlo\n`,
    );
    return ExitCode.Usage;
  }
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, content);
  opts.out(
    `Skill /forja instalada en ${target}\nAbre Claude Code y escribe /forja para adoptar el marco con una entrevista.\n`,
  );
  return ExitCode.Ok;
}
