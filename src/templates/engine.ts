/**
 * Motor de plantillas determinista y sin evaluación de código (SPEC §12, RNF-01).
 *
 * Sintaxis:
 *   {{ruta.al.valor}}        texto Markdown (neutraliza marcadores HTML)
 *   {{yaml ruta}}            escalar YAML entre comillas (frontmatter)
 *   {{json ruta}}            valor JSON
 *   {{raw ruta}}             sin escape (solo para valores generados por Forja)
 *   {{#each ruta}}…{{/each}} itera; dentro, `.` es el elemento; `@index` (0…), `@number` (01, 02…),
 *                            `@first` y `@last` dan la posición
 *   {{#if ruta}}…{{else}}…{{/if}}, {{#unless ruta}}…{{/unless}}
 *
 * Una sola pasada: el texto insertado nunca se vuelve a interpretar. Variable ausente = error.
 * Una etiqueta de bloque sola en su línea elimina la línea completa.
 */

export class TemplateError extends Error {
  constructor(
    message: string,
    readonly line: number,
  ) {
    super(`línea ${line}: ${message}`);
    this.name = "TemplateError";
  }
}

type Filter = "md" | "yaml" | "json" | "raw";
type Section = "each" | "if" | "unless";

type Node =
  | { kind: "text"; value: string }
  | { kind: "var"; path: string; filter: Filter; line: number }
  | {
      kind: "section";
      type: Section;
      path: string;
      body: Node[];
      alt: Node[];
      line: number;
    };

const TAG = /\{\{\s*([#/^]?)\s*([^}]*?)\s*\}\}/g;
const PATH =
  /^(\.|@index|@number|@last|@first|[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*)$/;

interface Token {
  text: string;
  tag?: { sigil: string; body: string; line: number };
}

/** Separa texto y etiquetas, quitando las líneas que solo contienen una etiqueta de bloque. */
function tokenize(src: string): Token[] {
  const text = src.replace(/\r\n?/g, "\n");
  const tokens: Token[] = [];
  let last = 0;
  for (const m of text.matchAll(TAG)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    const sigil = m[1] ?? "";
    const body = (m[2] ?? "").trim();
    const isBlock = sigil !== "" || body === "else";
    let cutStart = start;
    let cutEnd = end;
    if (isBlock) {
      const lineStart = text.lastIndexOf("\n", start - 1) + 1;
      const nl = text.indexOf("\n", end);
      const lineEnd = nl === -1 ? text.length : nl;
      const before = text.slice(lineStart, start);
      const after = text.slice(end, lineEnd);
      if (/^[ \t]*$/.test(before) && /^[ \t]*$/.test(after)) {
        cutStart = Math.max(lineStart, last);
        cutEnd = nl === -1 ? lineEnd : lineEnd + 1;
      }
    }
    const line = text.slice(0, start).split("\n").length;
    tokens.push({ text: text.slice(last, cutStart) });
    tokens.push({ text: "", tag: { sigil, body, line } });
    last = cutEnd;
  }
  tokens.push({ text: text.slice(last) });
  return tokens;
}

function parse(src: string): Node[] {
  const root: Node[] = [];
  const stack: Array<{
    node: Extract<Node, { kind: "section" }>;
    inAlt: boolean;
  }> = [];
  const current = (): Node[] => {
    const top = stack[stack.length - 1];
    return top ? (top.inAlt ? top.node.alt : top.node.body) : root;
  };

  for (const t of tokenize(src)) {
    if (t.text) current().push({ kind: "text", value: t.text });
    if (!t.tag) continue;
    const { sigil, body, line } = t.tag;

    if (sigil === "#") {
      const [type, path, ...rest] = body.split(/\s+/);
      if (type !== "each" && type !== "if" && type !== "unless") {
        throw new TemplateError(`bloque desconocido: #${type ?? ""}`, line);
      }
      if (!path || rest.length || !PATH.test(path))
        throw new TemplateError(`ruta inválida en #${type}`, line);
      const node: Extract<Node, { kind: "section" }> = {
        kind: "section",
        type,
        path,
        body: [],
        alt: [],
        line,
      };
      current().push(node);
      stack.push({ node, inAlt: false });
    } else if (sigil === "/") {
      const top = stack.pop();
      if (!top) throw new TemplateError(`cierre sin apertura: /${body}`, line);
      if (top.node.type !== body) {
        throw new TemplateError(
          `se esperaba /${top.node.type} (abierto en línea ${top.node.line})`,
          line,
        );
      }
    } else if (sigil === "^") {
      throw new TemplateError("sintaxis ^ no soportada; usa #unless", line);
    } else if (body === "else") {
      const top = stack[stack.length - 1];
      if (!top || top.node.type === "each" || top.inAlt)
        throw new TemplateError("else fuera de #if/#unless", line);
      top.inAlt = true;
    } else {
      const parts = body.split(/\s+/);
      let filter: Filter = "md";
      let path = parts[0] ?? "";
      if (parts.length === 2) {
        const f = parts[0];
        if (f !== "yaml" && f !== "json" && f !== "raw")
          throw new TemplateError(`filtro desconocido: ${f}`, line);
        filter = f;
        path = parts[1] ?? "";
      } else if (parts.length !== 1) {
        throw new TemplateError(`etiqueta inválida: {{${body}}}`, line);
      }
      if (!PATH.test(path))
        throw new TemplateError(`ruta inválida: ${path}`, line);
      current().push({ kind: "var", path, filter, line });
    }
  }
  const open = stack.pop();
  if (open)
    throw new TemplateError(`#${open.node.type} sin cerrar`, open.node.line);
  return root;
}

interface Scope {
  data: unknown;
  index?: number;
  length?: number;
  parent?: Scope;
}

function lookup(scope: Scope, path: string, line: number): unknown {
  if (path === ".") return scope.data;
  if (
    path === "@index" ||
    path === "@number" ||
    path === "@first" ||
    path === "@last"
  ) {
    if (scope.index === undefined)
      throw new TemplateError(`${path} fuera de #each`, line);
    if (path === "@index") return scope.index;
    if (path === "@number") return String(scope.index + 1).padStart(2, "0");
    if (path === "@first") return scope.index === 0;
    return scope.index === (scope.length ?? 0) - 1;
  }
  const [head, ...rest] = path.split(".");
  let s: Scope | undefined = scope;
  while (s) {
    if (
      s.data !== null &&
      typeof s.data === "object" &&
      Object.hasOwn(s.data, head as string)
    )
      break;
    s = s.parent;
  }
  if (!s) throw new TemplateError(`variable no definida: ${path}`, line);
  let value: unknown = (s.data as Record<string, unknown>)[head as string];
  for (const key of rest) {
    if (
      value === null ||
      typeof value !== "object" ||
      !Object.hasOwn(value, key)
    ) {
      throw new TemplateError(`variable no definida: ${path}`, line);
    }
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}

/** Neutraliza marcadores HTML/forja y llaves de plantilla en texto del usuario. */
export function escapeMarkdown(value: string): string {
  return value
    .replace(/<!--/g, "&lt;!--")
    .replace(/-->/g, "--&gt;")
    .replace(/\{\{/g, "{​{");
}

function stringify(value: unknown, filter: Filter, line: number): string {
  if (filter === "json") return JSON.stringify(value) ?? "null";
  if (value === undefined || value === null)
    throw new TemplateError("valor nulo", line);
  if (typeof value === "object")
    throw new TemplateError("no se puede insertar un objeto; usa json", line);
  const s = String(value).replace(/\r\n?/g, "\n");
  if (filter === "yaml") return JSON.stringify(s);
  if (filter === "raw") return s;
  return escapeMarkdown(s);
}

function truthy(v: unknown): boolean {
  if (Array.isArray(v)) return v.length > 0;
  return v !== undefined && v !== null && v !== false && v !== "" && v !== 0;
}

function renderNodes(nodes: Node[], scope: Scope, out: string[]): void {
  for (const n of nodes) {
    if (n.kind === "text") out.push(n.value);
    else if (n.kind === "var")
      out.push(stringify(lookup(scope, n.path, n.line), n.filter, n.line));
    else if (n.type === "each") {
      const list = lookup(scope, n.path, n.line);
      if (!Array.isArray(list))
        throw new TemplateError(`#each requiere una lista: ${n.path}`, n.line);
      list.forEach((item, index) => {
        renderNodes(
          n.body,
          { data: item, index, length: list.length, parent: scope },
          out,
        );
      });
    } else {
      const has = truthy(lookup(scope, n.path, n.line));
      renderNodes(has === (n.type === "if") ? n.body : n.alt, scope, out);
    }
  }
}

export interface CompiledTemplate {
  render(data: Record<string, unknown>): string;
}

export function compile(source: string): CompiledTemplate {
  const ast = parse(source);
  return {
    render(data) {
      const out: string[] = [];
      renderNodes(ast, { data }, out);
      return out.join("");
    },
  };
}

export function render(source: string, data: Record<string, unknown>): string {
  return compile(source).render(data);
}
