import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { resolveInside } from "./paths.js";

export type PlanAction = "create" | "merge" | "respect";

export interface PlannedFile {
  /** Ruta relativa al repo, con `/`. */
  path: string;
  action: PlanAction;
  /** Contenido final. Vacío para `respect`. */
  content: string;
}

export interface Plan {
  files: PlannedFile[];
}

/** Hash del plan: cambia si cambia cualquier byte de cualquier archivo o acción (RF-05). */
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
 * Única vía de escritura en el repo del usuario. Exige un plan aprobado cuyo hash coincida
 * con el que la persona aprobó, y solo escribe los archivos de ese plan (RF-06, RNF-03).
 * Nunca borra archivos.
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
      throw new UnapprovedPlanError("no hay plan aprobado: no se escribe nada");
    const actual = planHash(plan);
    if (actual !== approvedHash) {
      throw new UnapprovedPlanError(
        `el plan cambió desde su aprobación (aprobado ${approvedHash.slice(0, 12)}, actual ${actual.slice(0, 12)})`,
      );
    }
    const seen = new Set<string>();
    for (const f of plan.files) {
      resolveInside(root, f.path);
      if (seen.has(f.path))
        throw new UnapprovedPlanError(`ruta duplicada en el plan: ${f.path}`);
      seen.add(f.path);
    }
    return new Writer(root, plan);
  }

  /** Escribe los archivos `create` y `merge`. Devuelve las rutas escritas. */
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
