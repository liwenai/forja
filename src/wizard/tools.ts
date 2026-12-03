import { accessSync, constants } from "node:fs";
import path from "node:path";

/** Is there an executable with that name on PATH? (PATHEXT on Windows). */
export function onPath(
  bin: string,
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const dirs = (env.PATH ?? env.Path ?? "")
    .split(path.delimiter)
    .filter(Boolean);
  const exts =
    process.platform === "win32"
      ? (env.PATHEXT ?? ".EXE;.CMD;.BAT").split(";")
      : [""];
  for (const d of dirs) {
    for (const e of exts) {
      try {
        accessSync(path.join(d, bin + e), constants.X_OK);
        return true;
      } catch {
        /* sigue */
      }
    }
  }
  return false;
}

/** Local binary each tool needs (Context7 is a remote service). */
export const TOOL_BINARIES = {
  codegraph: "codegraph",
  mempalace: "mempalace-mcp",
  rtk: "rtk",
} as const;

export function installedTools(
  env: NodeJS.ProcessEnv = process.env,
): Array<keyof typeof TOOL_BINARIES> {
  return (
    Object.keys(TOOL_BINARIES) as Array<keyof typeof TOOL_BINARIES>
  ).filter((t) => onPath(TOOL_BINARIES[t], env));
}
