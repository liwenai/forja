import { createHash } from "node:crypto";
import { mkdir, mkdtemp, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

/**
 * Directorio de trabajo fuera del repo para diagnóstico, respuestas y plan.
 * Nada se escribe en el repo antes de aprobar (RF-06). Estable por repo para `--resume`.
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
    throw new Error(
      "el directorio temporal no puede estar dentro del repositorio",
    );
  }
  await mkdir(dir, { recursive: true, mode: 0o700 });
  return dir;
}

/** Directorio temporal desechable (tests). */
export function scratchDir(prefix = "forja-"): Promise<string> {
  return mkdtemp(path.join(tmpdir(), prefix));
}
