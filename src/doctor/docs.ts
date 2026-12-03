import path from "node:path";
import { parseDocument } from "../merge/blocks.js";
import { type Check, type Finding, proseLines } from "./types.js";

/** Documentos del marco: lo que Forja genera o gestiona en Markdown. */
export function frameworkDocs(files: string[]): string[] {
  return files.filter(
    (f) =>
      f === "AGENTS.md" ||
      f === "CLAUDE.md" ||
      (f.startsWith("docs/framework/") && f.endsWith(".md")) ||
      (f.startsWith("docs/specs/") && f.endsWith(".md")) ||
      (f.startsWith(".claude/") && f.endsWith(".md")),
  );
}

const LINK = /!?\[[^\]\n]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g;
const INLINE_CODE = /`[^`\n]*`/g;

function isLocalTarget(t: string): boolean {
  return (
    !/^[a-z][a-z0-9+.-]*:/i.test(t) &&
    !t.startsWith("#") &&
    !t.startsWith("//") &&
    !/[<>*{}$]/.test(t)
  );
}

/** DOC-02: enlaces Markdown e imports `@ruta` que apuntan a archivos inexistentes. */
export const checkReferences: Check = async (ctx) => {
  const findings: Finding[] = [];
  const dirs = new Set<string>();
  for (const f of ctx.files) {
    const parts = f.split("/");
    for (let i = 1; i < parts.length; i++)
      dirs.add(parts.slice(0, i).join("/"));
  }
  const exists = (rel: string) =>
    ctx.fileSet.has(rel) || dirs.has(rel.replace(/\/$/, ""));

  for (const file of frameworkDocs(ctx.files)) {
    const text = await ctx.read(file);
    if (text === null) continue;
    const dir = path.posix.dirname(file);
    for (const { line, text: l } of proseLines(text)) {
      const targets: string[] = [];
      for (const m of l.replace(INLINE_CODE, "").matchAll(LINK))
        targets.push(m[1] as string);
      const imp = /^@(\S+)\s*$/.exec(l.trim());
      if (file.endsWith("CLAUDE.md") && imp) targets.push(imp[1] as string);
      for (const raw of targets) {
        const t = decodeURI(raw.split("#")[0] as string);
        if (!t || !isLocalTarget(t)) continue;
        const rel = path.posix.normalize(
          t.startsWith("/") ? t.slice(1) : path.posix.join(dir, t),
        );
        if (rel.startsWith("..")) continue;
        if (!exists(rel)) {
          findings.push({
            check: "DOC-02",
            severity: "error",
            file,
            line,
            message: `referencia rota: ${raw}`,
          });
        }
      }
    }
  }
  return findings;
};

/** DOC-09: marcadores forja mal formados, sin cerrar, anidados o con id duplicado. */
export const checkMarkers: Check = async (ctx) => {
  const findings: Finding[] = [];
  const candidates = new Set([
    ...frameworkDocs(ctx.files),
    ...["SPEC.md", "TASKS.md"].filter((f) => ctx.fileSet.has(f)),
  ]);
  for (const file of candidates) {
    const text = await ctx.read(file);
    if (text === null || !text.includes("forja:")) continue;
    for (const issue of parseDocument(text).issues) {
      findings.push({
        check: "DOC-09",
        severity: "error",
        file,
        line: issue.line,
        message: issue.message,
      });
    }
  }
  return findings;
};
