import { describe, expect, it } from "vitest";
import {
  blocksOf,
  MarkerError,
  mergeDocument,
  parseDocument,
  serialize,
} from "../src/merge/blocks.js";

const core = (id: string, body: string, v = "0.1.0") =>
  `<!-- forja:core id=${id} version=${v} -->\n${body}<!-- /forja:core -->\n`;
const user = (id: string, body: string) =>
  `<!-- forja:user id=${id} -->\n${body}<!-- /forja:user -->\n`;

describe("parseDocument", () => {
  it("separa texto y bloques y serializa byte a byte", () => {
    const text = `# Título\n\n${core("ciclo", "núcleo\n")}\nmío\n${user("conv", "tabs\n")}fin`;
    const doc = parseDocument(text);
    expect(doc.issues).toEqual([]);
    expect(blocksOf(doc).map((b) => `${b.kind}:${b.id}`)).toEqual([
      "core:ciclo",
      "user:conv",
    ]);
    expect(blocksOf(doc)[0]?.attrs.version).toBe("0.1.0");
    expect(serialize(doc.segments)).toBe(text);
  });

  it("conserva CRLF", () => {
    const text =
      "a\r\n<!-- forja:core id=x -->\r\nb\r\n<!-- /forja:core -->\r\n";
    expect(serialize(parseDocument(text).segments)).toBe(text);
  });

  it("ignora marcadores dentro de bloques de código", () => {
    const text = `Ejemplo:\n\n\`\`\`markdown\n<!-- forja:core id=demo -->\nx\n\`\`\`\n`;
    const doc = parseDocument(text);
    expect(doc.issues).toEqual([]);
    expect(blocksOf(doc)).toEqual([]);
  });

  it.each([
    [`<!-- forja:core id=a -->\nx\n`, /sin cerrar/],
    [`<!-- /forja:core -->\n`, /sin apertura/],
    [
      `<!-- forja:core id=a -->\n<!-- /forja:user -->\n`,
      /se esperaba \/forja:core/,
    ],
    [`${core("a", "x\n")}${core("a", "y\n")}`, /id duplicado/],
    [`<!-- forja:core -->\nx\n<!-- /forja:core -->\n`, /id ausente/],
    [
      `<!-- forja:core id=a -->\n<!-- forja:user id=b -->\n<!-- /forja:core -->\n`,
      /anidado/,
    ],
    [`texto <!-- forja:core id=a --> en línea\n`, /mal formado/],
  ])("detecta marcadores inválidos en %j", (text, re) => {
    const issues = parseDocument(text).issues;
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.map((i) => i.message).join("|")).toMatch(re);
  });
});

describe("mergeDocument", () => {
  const generated = `# Proyecto\n\n${core("ciclo", "v2\n")}\n${user("conv", "plantilla\n")}`;

  it("crea si no existe", () => {
    expect(mergeDocument("AGENTS.md", null, generated)).toEqual({
      action: "create",
      content: generated,
      conflicts: [],
    });
  });

  it("archivo previo sin marcadores: se conserva íntegro como legado", () => {
    const legacy = "# Mis reglas\n\nUsar tabs.\n<!-- comentario -->";
    const r = mergeDocument("AGENTS.md", legacy, generated);
    expect(r.action).toBe("merge");
    expect(r.content.startsWith(generated)).toBe(true);
    const leg = blocksOf(parseDocument(r.content), "user").find(
      (b) => b.id === "legado",
    );
    expect(leg?.content).toBe(`${legacy}\n`);
  });

  it("solo reescribe bloques core; lo demás queda byte a byte", () => {
    const existing = `Intro mía\n\n${core("ciclo", "v1\n")}\nnotas mías\n${user("conv", "mis convenciones\n")}cola`;
    const r = mergeDocument("AGENTS.md", existing, generated);
    expect(r.action).toBe("merge");
    expect(r.content).toBe(existing.replace("v1\n", "v2\n"));
  });

  it("idempotente: segunda fusión no cambia nada", () => {
    const existing = `Intro\n${core("ciclo", "v1\n")}`;
    const once = mergeDocument("AGENTS.md", existing, generated).content;
    const twice = mergeDocument("AGENTS.md", once, generated);
    expect(twice.action).toBe("respect");
    expect(twice.content).toBe(once);
  });

  it("añade al final bloques core nuevos", () => {
    const gen2 = `${core("ciclo", "v1\n")}${core("seguridad", "s\n")}`;
    const r = mergeDocument(
      "AGENTS.md",
      `x\n${core("ciclo", "v1\n")}mío`,
      gen2,
    );
    expect(r.content).toBe(
      `x\n${core("ciclo", "v1\n")}mío\n\n${core("seguridad", "s\n")}`,
    );
  });

  it("bloque core editado por el usuario: conflicto y se conserva su versión", () => {
    const base = core("ciclo", "v1\n");
    const existing = `${core("ciclo", "v1 editado a mano\n")}`;
    const r = mergeDocument("AGENTS.md", existing, generated, base);
    expect(r.action).toBe("respect");
    expect(r.conflicts).toEqual([
      { id: "ciclo", message: expect.stringMatching(/editado a mano/) },
    ]);
    expect(r.content).toBe(existing);
  });

  it("bloques user del generado nunca pisan los existentes", () => {
    const existing = `${user("conv", "lo mío\n")}`;
    const r = mergeDocument("AGENTS.md", existing, generated);
    expect(blocksOf(parseDocument(r.content), "user")[0]?.content).toBe(
      "lo mío\n",
    );
  });

  it("marcadores rotos en el existente: error, no se escribe", () => {
    expect(() =>
      mergeDocument("AGENTS.md", "<!-- forja:core id=a -->\n", generated),
    ).toThrow(MarkerError);
  });

  it("archivo existente vacío: se usa el generado", () => {
    expect(mergeDocument("AGENTS.md", "  \n", generated).content).toBe(
      generated,
    );
  });
});
