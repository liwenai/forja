import path from "node:path";

/** Repo-relative path, always with `/`, without a leading `./`. */
export function toRepoPath(root: string, absolute: string): string {
  const rel = path.relative(root, absolute);
  return rel.split(path.sep).join("/");
}

/** Resolves a repo path to absolute and rejects anything outside the root. */
export function resolveInside(root: string, repoPath: string): string {
  if (repoPath.includes("\0"))
    throw new Error(`invalid path: ${JSON.stringify(repoPath)}`);
  const normalized = repoPath.replace(/\\/g, "/");
  if (path.posix.isAbsolute(normalized) || /^[A-Za-z]:/.test(normalized)) {
    throw new Error(`absolute path not allowed: ${repoPath}`);
  }
  const abs = path.resolve(root, ...normalized.split("/"));
  const rel = path.relative(root, abs);
  if (rel === "" || rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error(`path outside the repository: ${repoPath}`);
  }
  return abs;
}
