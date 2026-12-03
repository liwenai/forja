import { createHash } from "node:crypto";
import { lstat, readdir, readFile, readlink } from "node:fs/promises";
import path from "node:path";
import { toRepoPath } from "./paths.js";

const SKIP_DIRS = new Set([".git", "node_modules"]);

/**
 * Hash SHA-256 estable del árbol de trabajo: rutas (con `/`) y contenido de archivos y enlaces.
 * Ignora `.git` y `node_modules`. Mismo árbol → mismo hash en cualquier SO (RNF-02).
 */
export async function hashTree(root: string): Promise<string> {
  const entries: string[] = [];

  async function walk(dir: string): Promise<void> {
    const names = (await readdir(dir)).sort();
    for (const name of names) {
      const abs = path.join(dir, name);
      const st = await lstat(abs);
      const rel = toRepoPath(root, abs);
      if (st.isDirectory()) {
        if (!SKIP_DIRS.has(name)) await walk(abs);
      } else if (st.isSymbolicLink()) {
        entries.push(`L ${rel} ${(await readlink(abs)).replace(/\\/g, "/")}`);
      } else if (st.isFile()) {
        const digest = createHash("sha256")
          .update(await readFile(abs))
          .digest("hex");
        entries.push(`F ${rel} ${digest}`);
      }
    }
  }

  await walk(root);
  entries.sort();
  return createHash("sha256").update(entries.join("\n")).digest("hex");
}
