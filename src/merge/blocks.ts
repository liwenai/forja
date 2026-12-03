/**
 * Bloques marcados (SPEC §6.4): permiten que Forja actualice su parte de un archivo
 * sin tocar la del usuario.
 *
 *   <!-- forja:core id=ciclo version=0.1.0 -->   … contenido del núcleo …   <!-- /forja:core -->
 *   <!-- forja:user id=convenciones -->           … contenido del usuario …  <!-- /forja:user -->
 *
 * Los marcadores dentro de bloques de código (``` o ~~~) se ignoran.
 */

export type BlockKind = "core" | "user";

export interface Block {
  kind: BlockKind;
  id: string;
  attrs: Record<string, string>;
  /** Línea de apertura (1-based) y texto exacto de la apertura. */
  line: number;
  open: string;
  /** Contenido entre apertura y cierre, byte a byte. */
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

/** Divide en líneas conservando el salto de cada una. */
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
            message: `bloque anidado dentro de forja:${open.kind} (línea ${open.line})`,
          });
        } else {
          const attrs = parseAttrs(o[2] ?? "");
          const id = attrs.id ?? "";
          if (!ID.test(id))
            issues.push({
              line: lineNo,
              message: `id ausente o inválido: "${id}"`,
            });
          const prev = ids.get(id);
          if (prev !== undefined)
            issues.push({
              line: lineNo,
              message: `id duplicado "${id}" (línea ${prev})`,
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
            message: `cierre /forja:${c[1]} sin apertura`,
          });
        } else if (open.kind !== c[1]) {
          issues.push({
            line: lineNo,
            message: `se esperaba /forja:${open.kind} (abierto en línea ${open.line})`,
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
        issues.push({ line: lineNo, message: "marcador forja mal formado" });
    }
    if (open) open.content += raw;
    else buffer += raw;
  });

  if (open) {
    const o = open as { kind: BlockKind; line: number };
    issues.push({ line: o.line, message: `forja:${o.kind} sin cerrar` });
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

/** Envuelve contenido existente sin marcadores en un bloque de usuario, sin alterarlo. */
export function wrapLegacy(content: string, id = "legado"): string {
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
      `${file}: marcadores inválidos: ${issues.map((i) => `línea ${i.line} ${i.message}`).join("; ")}`,
    );
    this.name = "MarkerError";
  }
}

/**
 * Fusiona un archivo generado con el existente (SPEC §7.2 ④, RF-07).
 *
 * - No existe → `create`.
 * - Existe sin marcadores → contenido generado + el existente íntegro en `forja:user id=legado`.
 * - Existe con marcadores → solo se reescriben los bloques `forja:core`; todo lo demás se conserva
 *   byte a byte. Bloques core nuevos se añaden al final. Si el usuario editó un bloque core
 *   (difiere de `base`) se conserva su versión y se informa conflicto.
 * - Resultado idéntico al existente → `respect`.
 */
export function mergeDocument(
  file: string,
  existing: string | null,
  generated: string,
  base?: string | null,
): MergeResult {
  const gen = parseDocument(generated);
  if (gen.issues.length)
    throw new MarkerError(`${file} (plantilla)`, gen.issues);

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
          "bloque del núcleo editado a mano; se conserva tu versión (resolver con forja upgrade)",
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
