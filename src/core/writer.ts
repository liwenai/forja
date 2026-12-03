import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { resolveInside } from "./paths.js";

export type PlanAction = "create" | "merge" | "respect";

export interface PlannedFile {
  /** Repo-relative path, with `/`. */
  path: string;
  action: PlanAction;
  /** Final content. Empty for `respect`. */
  content: string;
}

export interface Plan {
  files: PlannedFile[];
}

/** Plan hash: changes if any byte of any file or action changes (RF-05). */
export function planHash(plan: Plan): string {
  const h = createHash("sha256");
  const sorted = [...plan.files].sort((a, b) =>
    a.path < b.path ? -1 : a.path > b.path ? 1 : 0,
  );
  for (const f of sorted) {
    h.update(`${f.action}\0${f.path}\0${f.content.length}\0`);
    h.update(f.content);
    h.update("\0");
  }
  return h.digest("hex");
}

export class UnapprovedPlanError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnapprovedPlanError";
  }
}

/**
 * The only way to write to the user's repo. Requires an approved plan whose hash matches
 * the one the person approved, and writes only the files in that plan (RF-06, RNF-03).
 * Never deletes files.
 */
export class Writer {
  private constructor(
    private readonly root: string,
    private readonly plan: Plan,
  ) {}

  static approve(
    root: string,
    plan: Plan,
    approvedHash: string | undefined,
  ): Writer {
    if (!approvedHash)
      throw new UnapprovedPlanError("no approved plan: nothing is written");
    const actual = planHash(plan);
    if (actual !== approvedHash) {
      throw new UnapprovedPlanError(
        `the plan changed since it was approved (approved ${approvedHash.slice(0, 12)}, current ${actual.slice(0, 12)})`,
      );
    }
    const seen = new Set<string>();
    for (const f of plan.files) {
      resolveInside(root, f.path);
      if (seen.has(f.path))
        throw new UnapprovedPlanError(`duplicate path in the plan: ${f.path}`);
      seen.add(f.path);
    }
    return new Writer(root, plan);
  }

  /** Writes the `create` and `merge` files. Returns the written paths. */
  async apply(): Promise<string[]> {
    const written: string[] = [];
    for (const f of this.plan.files) {
      if (f.action === "respect") continue;
      const abs = resolveInside(this.root, f.path);
      await mkdir(path.dirname(abs), { recursive: true });
      await writeFile(abs, f.content, "utf8");
      written.push(f.path);
    }
    return written;
  }
}
