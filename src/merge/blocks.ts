/**
 * Marked blocks (SPEC §6.4): let Forja update its part of a file
 * without touching the user's part.
 *
 *   <!-- forja:core id=lifecycle version=0.1.0 -->   … core content …   <!-- /forja:core -->
 *   <!-- forja:user id=conventions -->                … user content …   <!-- /forja:user -->
 *
 * Markers inside code fences (``` or ~~~) are ignored.
 */

export type BlockKind = "core" | "user";

export interface Block {
  kind: BlockKind;
  id: string;
  attrs: Record<string, string>;
  /** Opening line (1-based) and exact opening text. */
  line: number;
  open: string;
  /** Content between opening and closing, byte for byte. */
  content: string;
  close: string;
}

export type Segment =
  | { type: "text"; value: string }
  | { type: "block"; block: Block };

export interface MarkerIssue {
  line: number;
  message: string;
}

export interface ParsedDocument {
  segments: Segment[];
  issues: MarkerIssue[];
}

const OPEN =
  /^[ \t]*<!--\s*forja:(core|user)((?:\s+[a-z]+=[^\s>]+)*)\s*-->[ \t]*$/;
const CLOSE = /^[ \t]*<!--\s*\/forja:(core|user)\s*-->[ \t]*$/;
const ANY_MARKER = /<!--\s*\/?forja:/;
const FENCE = /^[ \t]{0,3}(`{3,}|~{3,})/;
const ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

function parseAttrs(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const m of raw.matchAll(/([a-z]+)=([^\s>]+)/g))
    attrs[m[1] as string] = m[2] as string;
  return attrs;
}

/** Splits into lines, keeping each line break. */
function splitLines(text: string): string[] {
  return text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
}

export function parseDocument(text: string): ParsedDocument {
  const segments: Segment[] = [];
  const issues: MarkerIssue[] = [];
  const ids = new Map<string, number>();
  let fence: string | null = null;
  let buffer = "";
  let open: {
    kind: BlockKind;
    attrs: Record<string, string>;
    line: number;
    text: string;
    content: string;
  } | null = null;

  const lines = splitLines(text);
  lines.forEach((raw, i) => {
    const lineNo = i + 1;
    const line = raw.replace(/\r?\n$/, "");
    const fm = FENCE.exec(line);
    if (fence) {
      if (
        fm &&
        fm[1]?.[0] === fence[0] &&
        (fm[1]?.length ?? 0) >= fence.length &&
        line.trim() === fm[1]
      )
        fence = null;
    } else if (fm) {
      fence = fm[1] ?? null;
    } else {
      const o = OPEN.exec(line);
      const c = CLOSE.exec(line);
      if (o) {
        if (open) {
          issues.push({
            line: lineNo,
            message: `block nested inside forja:${open.kind} (line ${open.line})`,
          });
        } else {
          const attrs = parseAttrs(o[2] ?? "");
          const id = attrs.id ?? "";
          if (!ID.test(id))
            issues.push({
              line: lineNo,
              message: `missing or invalid id: "${id}"`,
            });
          const prev = ids.get(id);
          if (prev !== undefined)
            issues.push({
              line: lineNo,
              message: `duplicate id "${id}" (line ${prev})`,
            });
          ids.set(id, lineNo);
          if (buffer) segments.push({ type: "text", value: buffer });
          buffer = "";
          open = {
            kind: o[1] as BlockKind,
            attrs,
            line: lineNo,
            text: raw,
            content: "",
          };
        }
        return;
      }
      if (c) {
        if (!open) {
          issues.push({
            line: lineNo,
            message: `closing /forja:${c[1]} without opening`,
          });
        } else if (open.kind !== c[1]) {
          issues.push({
            line: lineNo,
            message: `expected /forja:${open.kind} (opened on line ${open.line})`,
          });
        } else {
          segments.push({
            type: "block",
            block: {
              kind: open.kind,
              id: open.attrs.id ?? "",
              attrs: open.attrs,
              line: open.line,
              open: open.text,
              content: open.content,
              close: raw,
            },
          });
          open = null;
        }
        return;
      }
      if (ANY_MARKER.test(line))
        issues.push({ line: lineNo, message: "malformed forja marker" });
    }
    if (open) open.content += raw;
    else buffer += raw;
  });

  if (open) {
    const o = open as { kind: BlockKind; line: number };
    issues.push({ line: o.line, message: `forja:${o.kind} not closed` });
  }
  if (buffer) segments.push({ type: "text", value: buffer });
  return { segments, issues };
}

export function serialize(segments: Segment[]): string {
  return segments
    .map((s) =>
      s.type === "text"
        ? s.value
        : s.block.open + s.block.content + s.block.close,
    )
    .join("");
}

export function hasMarkers(doc: ParsedDocument): boolean {
  return doc.segments.some((s) => s.type === "block");
}

export function blocksOf(doc: ParsedDocument, kind?: BlockKind): Block[] {
  return doc.segments.flatMap((s) =>
    s.type === "block" && (!kind || s.block.kind === kind) ? [s.block] : [],
  );
}

const ensureNl = (s: string): string =>
  s === "" || s.endsWith("\n") ? s : `${s}\n`;

/** Wraps existing unmarked content in a user block, unchanged. */
export function wrapLegacy(content: string, id = "legacy"): string {
  return `<!-- forja:user id=${id} -->\n${ensureNl(content)}<!-- /forja:user -->\n`;
}

export type MergeAction = "create" | "merge" | "respect";

export interface MergeConflict {
  id: string;
  message: string;
}

export interface MergeResult {
  action: MergeAction;
  content: string;
  conflicts: MergeConflict[];
}

export class MarkerError extends Error {
  constructor(
    readonly file: string,
    readonly issues: MarkerIssue[],
  ) {
    super(
      `${file}: invalid markers: ${issues.map((i) => `line ${i.line} ${i.message}`).join("; ")}`,
    );
    this.name = "MarkerError";
  }
}

/**
 * Merges a generated file with the existing one (SPEC §7.2 ④, RF-07).
 *
 * - Missing → `create`.
 * - Exists without markers → generated content + the existing file intact in `forja:user id=legacy`.
 * - Exists with markers → only `forja:core` blocks are rewritten; everything else is kept
 *   byte for byte. New core blocks are appended. If the user edited a core block
 *   (differs from `base`) their version is kept and a conflict is reported.
 * - Result identical to the existing file → `respect`.
 */
export function mergeDocument(
  file: string,
  existing: string | null,
  generated: string,
  base?: string | null,
): MergeResult {
  const gen = parseDocument(generated);
  if (gen.issues.length)
    throw new MarkerError(`${file} (template)`, gen.issues);

  if (existing === null)
    return { action: "create", content: generated, conflicts: [] };

  const cur = parseDocument(existing);
  if (cur.issues.length) throw new MarkerError(file, cur.issues);

  if (!hasMarkers(cur)) {
    if (existing.trim() === "")
      return { action: "merge", content: generated, conflicts: [] };
    const content = `${ensureNl(generated)}\n${wrapLegacy(existing)}`;
    return { action: "merge", content, conflicts: [] };
  }

  const genCore = new Map(blocksOf(gen, "core").map((b) => [b.id, b]));
  const baseCore = base
    ? new Map(blocksOf(parseDocument(base), "core").map((b) => [b.id, b]))
    : null;
  const conflicts: MergeConflict[] = [];
  const seen = new Set<string>();

  const segments: Segment[] = cur.segments.map((s) => {
    if (s.type !== "block" || s.block.kind !== "core") return s;
    const next = genCore.get(s.block.id);
    if (!next) return s;
    seen.add(s.block.id);
    if (next.content === s.block.content && next.open === s.block.open)
      return s;
    const prior = baseCore?.get(s.block.id);
    if (prior && prior.content !== s.block.content) {
      conflicts.push({
        id: s.block.id,
        message:
          "core block edited by hand; your version is kept (resolve with forja upgrade)",
      });
      return s;
    }
    return {
      type: "block",
      block: {
        ...s.block,
        open: next.open,
        content: next.content,
        close: next.close,
      },
    };
  });

  const missing = blocksOf(gen, "core").filter((b) => !seen.has(b.id));
  if (missing.length) {
    const last = segments[segments.length - 1];
    if (last && last.type === "text" && !last.value.endsWith("\n"))
      last.value += "\n";
    else if (last && last.type === "block" && !last.block.close.endsWith("\n"))
      last.block.close += "\n";
    for (const b of missing) {
      segments.push({ type: "text", value: "\n" });
      segments.push({ type: "block", block: b });
    }
  }

  const content = serialize(segments);
  return {
    action: content === existing ? "respect" : "merge",
    content,
    conflicts,
  };
}
