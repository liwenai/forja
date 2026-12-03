import { git } from "./files.js";

export interface GitInfo {
  isRepo: boolean;
  branch?: string;
  dirty?: string[];
}

export async function detectGit(root: string): Promise<GitInfo> {
  const inside = await git(root, ["rev-parse", "--is-inside-work-tree"]);
  if (inside?.trim() !== "true") return { isRepo: false };
  const branch = (await git(root, ["branch", "--show-current"]))?.trim();
  const status =
    (await git(root, [
      "status",
      "--porcelain=v1",
      "-z",
      "--untracked-files=all",
    ])) ?? "";
  const dirty: string[] = [];
  const parts = status.split("\0");
  for (let i = 0; i < parts.length; i++) {
    const entry = parts[i];
    if (!entry || entry.length < 4) continue;
    const code = entry.slice(0, 2);
    dirty.push(entry.slice(3));
    if (code.includes("R") || code.includes("C")) i++; // el siguiente campo es la ruta de origen
  }
  return { isRepo: true, ...(branch ? { branch } : {}), dirty: dirty.sort() };
}
