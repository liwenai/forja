import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Writer } from "../core/writer.js";
import { GIT_ENV } from "../diagnose/files.js";
import { detectGit } from "../diagnose/gitinfo.js";
import { type AdoptionPlan, toWriterPlan } from "./plan.js";

const exec = promisify(execFile);

export class ApplyError extends Error {}

export interface ApplyOptions {
  /** Hash que la persona aprobó. */
  approvedHash: string;
  /** Rama de escritura; null = rama actual (solo init en repo nuevo). */
  branch: string | null;
  /** Permite cambios sin commit en archivos que el plan no toca. */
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
 * Escribe un plan aprobado (SPEC §7.2 ④, RF-06, RF-07, RNF-03): exige repo git y el hash aprobado,
 * protege cambios sin commit, crea la rama de trabajo y escribe. Nunca hace commit ni borra.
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
    throw new ApplyError(
      "se necesita un repositorio git para escribir el marco",
    );

  const touched = new Set(
    plan.entries.filter((e) => e.action !== "respect").map((e) => e.path),
  );
  const dirty = git.dirty ?? [];
  const dirtyTouched = dirty.filter((d) => touched.has(d));
  if (dirtyTouched.length) {
    throw new ApplyError(
      `hay cambios sin commit en archivos que Forja modificaría: ${dirtyTouched.join(", ")}`,
    );
  }
  if (dirty.length && !opts.allowDirty) {
    throw new ApplyError(
      `hay ${dirty.length} archivo(s) con cambios sin commit; haz commit o stash, o usa --allow-dirty (no se tocan)`,
    );
  }

  if (opts.branch) {
    if (await branchExists(root, opts.branch)) {
      throw new ApplyError(
        `la rama ${opts.branch} ya existe; usa --branch <otra>`,
      );
    }
    await exec("git", ["-C", root, "switch", "-q", "-c", opts.branch], {
      env: GIT_ENV,
    });
  }

  const written = await writer.apply();
  return { branch: opts.branch, written };
}
