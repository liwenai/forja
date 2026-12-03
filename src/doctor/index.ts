import { readFile, realpath } from "node:fs/promises";
import path from "node:path";
import type { ForjaManifest } from "../core/manifest.js";
import { validateSchema } from "../core/schema.js";
import { listFiles } from "../diagnose/files.js";
import { detectGit } from "../diagnose/gitinfo.js";
import {
  checkCommands,
  checkCoreEdits,
  checkDerived,
  checkFrontmatter,
  checkManifest,
  checkPermissions,
  checkSecrets,
} from "./config.js";
import { checkMarkers, checkReferences } from "./docs.js";
import {
  checkEvidence,
  checkFeatures,
  checkIds,
  checkReleases,
} from "./trace.js";
import {
  CHECKS,
  type Check,
  type CheckId,
  type DoctorContext,
  type Finding,
} from "./types.js";

export { CHECKS, type CheckId, type Finding } from "./types.js";

const ALL: Array<[CheckId, Check]> = [
  ["DOC-01", checkManifest],
  ["DOC-02", checkReferences],
  ["DOC-03", checkIds],
  ["DOC-04", checkEvidence],
  ["DOC-05", checkPermissions],
  ["DOC-06", checkReleases],
  ["DOC-07", checkCommands],
  ["DOC-08", checkDerived],
  ["DOC-09", checkMarkers],
  ["DOC-10", checkCoreEdits],
  ["DOC-11", checkFeatures],
  ["DOC-12", checkSecrets],
  ["DOC-13", checkFrontmatter],
];

export interface DoctorReport {
  doctorVersion: 1;
  ok: boolean;
  errors: number;
  warnings: number;
  findings: Finding[];
}

/** `forja doctor` (RF-10): runs DOC-01…DOC-13. Read-only. */
export async function runDoctor(rootArg: string): Promise<DoctorReport> {
  const root = await realpath(rootArg);
  const git = await detectGit(root);
  const files = await listFiles(root, git.isRepo);
  const fileSet = new Set(files);
  const cache = new Map<string, Promise<string | null>>();
  const read = (rel: string): Promise<string | null> => {
    let p = cache.get(rel);
    if (!p) {
      p = readFile(path.join(root, ...rel.split("/")), "utf8").catch(
        () => null,
      );
      cache.set(rel, p);
    }
    return p;
  };

  let manifest: ForjaManifest | null = null;
  const raw = await read("forja.json");
  if (raw !== null) {
    try {
      const v = validateSchema<ForjaManifest>("forja", JSON.parse(raw));
      if (v.ok) manifest = v.value;
    } catch {
      /* reported by DOC-01 */
    }
  }

  const ctx: DoctorContext = { root, files, fileSet, read, manifest };
  const results = await Promise.all(
    ALL.map(async ([id, check]) => {
      try {
        return await check(ctx);
      } catch (e) {
        return [
          {
            check: id,
            severity: "error" as const,
            message: `check failed: ${e instanceof Error ? e.message : String(e)}`,
          },
        ];
      }
    }),
  );
  const findings = results.flat();
  const errors = findings.filter((f) => f.severity === "error").length;
  return {
    doctorVersion: 1,
    ok: errors === 0,
    errors,
    warnings: findings.length - errors,
    findings,
  };
}

/** Human-readable output: grouped by check, with file:line. */
export function formatDoctor(
  r: DoctorReport,
  paint: (
    s: string,
    style: "red" | "yellow" | "green" | "dim" | "bold",
  ) => string = (s) => s,
): string {
  const out: string[] = [];
  const byCheck = new Map<CheckId, Finding[]>();
  for (const f of r.findings)
    byCheck.set(f.check, [...(byCheck.get(f.check) ?? []), f]);
  for (const id of Object.keys(CHECKS) as CheckId[]) {
    const list = byCheck.get(id);
    if (!list) continue;
    const isError = list.some((f) => f.severity === "error");
    out.push(
      `${isError ? paint("✗", "red") : paint("!", "yellow")} ${paint(id, "bold")} ${CHECKS[id].title}`,
    );
    for (const f of list) {
      const where = f.file ? `${f.file}${f.line ? `:${f.line}` : ""}` : "";
      out.push(`    ${where ? `${paint(where, "dim")}  ` : ""}${f.message}`);
    }
  }
  const clean = (Object.keys(CHECKS) as CheckId[]).filter(
    (id) => !byCheck.has(id),
  ).length;
  out.push(`${paint("✓", "green")} ${clean} of 13 checks clean`);
  out.push(
    r.ok
      ? paint(
          `Result: green${r.warnings ? ` (${r.warnings} warning${r.warnings === 1 ? "" : "s"})` : ""}`,
          "green",
        )
      : paint(
          `Result: red (${r.errors} error${r.errors === 1 ? "" : "s"}, ${r.warnings} warning${r.warnings === 1 ? "" : "s"})`,
          "red",
        ),
  );
  return `${out.join("\n")}\n`;
}
