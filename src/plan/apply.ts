import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Writer } from "../core/writer.js";
import { GIT_ENV } from "../diagnose/files.js";
import { detectGit } from "../diagnose/gitinfo.js";
import { type AdoptionPlan, toWriterPlan } from "./plan.js";

const exec = promisify(execFile);

export class ApplyError extends Error {}

export interface ApplyOptions {
  /** Hash the person approved. */
  approvedHash: string;
  /** Branch to write to; null = current branch (only init in a new repo). */
  branch: string | null;
  /** Allows uncommitted changes in files the plan does not touch. */
  allowDirty?: boolean;
}

export interface ApplyResult {
  branch: string | null;
  written: string[];
}

async function branchExists(root: string, name: string): Promise<boolean> {
  try {
    await exec(
      "git",
      ["-C", root, "rev-parse", "--verify", "--quiet", `refs/heads/${name}`],
      { env: GIT_ENV },
    );
    return true;
  } catch {
    return false;
  }
}

/**
 * Writes an approved plan (SPEC §7.2 ④, RF-06, RF-07, RNF-03): requires a git repo and the approved hash,
 * protects uncommitted changes, creates the work branch and writes. Never commits or deletes.
 */
export async function applyPlan(
  root: string,
  plan: AdoptionPlan,
  opts: ApplyOptions,
): Promise<ApplyResult> {
  const writer = Writer.approve(
    root,
    toWriterPlan(plan.entries),
    opts.approvedHash,
  );

  const git = await detectGit(root);
  if (!git.isRepo)
    throw new ApplyError("a git repository is required to write the framework");

  const touched = new Set(
    plan.entries.filter((e) => e.action !== "respect").map((e) => e.path),
  );
  const dirty = git.dirty ?? [];
  const dirtyTouched = dirty.filter((d) => touched.has(d));
  if (dirtyTouched.length) {
    throw new ApplyError(
      `there are uncommitted changes in files Forja would modify: ${dirtyTouched.join(", ")}`,
    );
  }
  if (dirty.length && !opts.allowDirty) {
    throw new ApplyError(
      `${dirty.length} file(s) have uncommitted changes; commit or stash them, or use --allow-dirty (they are not touched)`,
    );
  }

  if (opts.branch) {
    if (await branchExists(root, opts.branch)) {
      throw new ApplyError(
        `branch ${opts.branch} already exists; use --branch <other>`,
      );
    }
    await exec("git", ["-C", root, "switch", "-q", "-c", opts.branch], {
      env: GIT_ENV,
    });
  }

  const written = await writer.apply();
  return { branch: opts.branch, written };
}
