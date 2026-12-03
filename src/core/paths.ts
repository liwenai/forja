import path from "node:path";

/** Ruta relativa al repo, siempre con `/`, sin `./` inicial. */
export function toRepoPath(root: string, absolute: string): string {
  const rel = path.relative(root, absolute);
  return rel.split(path.sep).join("/");
}

/** Resuelve una ruta del repo a absoluta y rechaza cualquier salida de la raíz. */
export function resolveInside(root: string, repoPath: string): string {
  if (repoPath.includes("\0"))
    throw new Error(`ruta inválida: ${JSON.stringify(repoPath)}`);
  const normalized = repoPath.replace(/\\/g, "/");
  if (path.posix.isAbsolute(normalized) || /^[A-Za-z]:/.test(normalized)) {
    throw new Error(`ruta absoluta no permitida: ${repoPath}`);
  }
  const abs = path.resolve(root, ...normalized.split("/"));
  const rel = path.relative(root, abs);
  if (rel === "" || rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error(`ruta fuera del repositorio: ${repoPath}`);
  }
  return abs;
}
