import { execFile } from "node:child_process";
import { lstat, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { toRepoPath } from "../core/paths.js";

const exec = promisify(execFile);

/** Entorno para git en solo lectura: sin locks opcionales (no reescribe el índice). */
export const GIT_ENV = { ...process.env, GIT_OPTIONAL_LOCKS: "0", LC_ALL: "C" };

export async function git(
  root: string,
  args: string[],
): Promise<string | null> {
  try {
    const { stdout } = await exec("git", ["-C", root, ...args], {
      env: GIT_ENV,
      maxBuffer: 64 * 1024 * 1024,
      windowsHide: true,
    });
    return stdout;
  } catch {
    return null;
  }
}

const SKIP_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  "build",
  "out",
  "coverage",
  "target",
  "vendor",
  ".venv",
  "venv",
  "__pycache__",
  ".next",
  ".nuxt",
  ".turbo",
  ".cache",
]);

/** Directorios generados, dependencias instaladas y cachés: no son código del proyecto. */
export function skipDir(name: string): boolean {
  return (
    SKIP_DIRS.has(name) ||
    name.startsWith(".venv") ||
    name.startsWith("venv") ||
    name.endsWith("_cache") ||
    name === "site-packages" ||
    name === ".tox" ||
    name === ".gradle" ||
    name === ".terraform" ||
    name.endsWith(".egg-info")
  );
}

export const MAX_FILES = 50_000;

/**
 * Archivos del proyecto como rutas del repo. Con git: versionados + no ignorados
 * (respeta .gitignore). Sin git: recorrido del árbol saltando directorios generados.
 */
export async function listFiles(
  root: string,
  isRepo: boolean,
): Promise<string[]> {
  if (isRepo) {
    const out = await git(root, [
      "ls-files",
      "-z",
      "--cached",
      "--others",
      "--exclude-standard",
    ]);
    if (out !== null) {
      const files = [...new Set(out.split("\0").filter(Boolean))].sort();
      return files.slice(0, MAX_FILES);
    }
  }
  const files: string[] = [];
  async function walk(dir: string): Promise<void> {
    if (files.length >= MAX_FILES) return;
    for (const name of (await readdir(dir)).sort()) {
      const abs = path.join(dir, name);
      const st = await lstat(abs);
      if (st.isDirectory()) {
        if (!skipDir(name)) await walk(abs);
      } else if (st.isFile()) {
        files.push(toRepoPath(root, abs));
        if (files.length >= MAX_FILES) return;
      }
    }
  }
  await walk(root);
  return files.sort();
}

/** Lee un archivo del repo como texto; null si no existe o no es legible. */
export async function readText(
  root: string,
  repoPath: string,
): Promise<string | null> {
  try {
    return await readFile(path.join(root, ...repoPath.split("/")), "utf8");
  } catch {
    return null;
  }
}

export async function readJson<T = Record<string, unknown>>(
  root: string,
  repoPath: string,
): Promise<T | null> {
  const text = await readText(root, repoPath);
  if (text === null) return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export const basename = (p: string): string => p.slice(p.lastIndexOf("/") + 1);
export const depth = (p: string): number => p.split("/").length - 1;
