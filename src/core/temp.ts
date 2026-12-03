import { createHash } from "node:crypto";
import { mkdir, mkdtemp, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

/**
 * Working directory outside the repo for the diagnosis, answers and plan.
 * Nothing is written to the repo before approval (RF-06). Stable per repo for `--resume`.
 */
export async function sessionDir(
  repoRoot: string,
  base: string = tmpdir(),
): Promise<string> {
  const real = await realpath(repoRoot);
  const id = createHash("sha256").update(real).digest("hex").slice(0, 16);
  const dir = path.join(await realpath(base), `forja-${id}`);
  const rel = path.relative(real, dir);
  if (!rel.startsWith("..") && !path.isAbsolute(rel)) {
    throw new Error("the temporary directory cannot be inside the repository");
  }
  await mkdir(dir, { recursive: true, mode: 0o700 });
  return dir;
}

/** Disposable temporary directory (tests). */
export function scratchDir(prefix = "forja-"): Promise<string> {
  return mkdtemp(path.join(tmpdir(), prefix));
}
