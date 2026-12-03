import { describe, expect, it } from "vitest";
import { compile, render, TemplateError } from "../src/templates/engine.js";

describe("motor de plantillas", () => {
  it("sustituye rutas anidadas", () => {
    expect(render("# {{project.name}}\n", { project: { name: "juego" } })).toBe(
      "# juego\n",
    );
  });

  it("variable ausente es error con línea", () => {
    expect(() => render("a\n{{x.y}}\n", { x: {} })).toThrow(
      /línea 2: variable no definida: x.y/,
    );
  });

  it("each con . , @index y @last; elimina líneas de etiqueta", () => {
    const tpl =
      "Roles:\n{{#each roles}}\n- {{@index}} {{id}}{{#unless @last}},{{/unless}}\n{{/each}}\nfin\n";
    expect(render(tpl, { roles: [{ id: "a" }, { id: "b" }] })).toBe(
      "Roles:\n- 0 a,\n- 1 b\nfin\n",
    );
  });

  it("@number numera desde 01", () => {
    expect(
      render("{{#each xs}}RNF-{{@number}} {{/each}}", { xs: ["a", "b"] }),
    ).toBe("RNF-01 RNF-02 ");
  });

  it("each sobre lista de textos usa .", () => {
    expect(render("{{#each xs}}[{{.}}]{{/each}}", { xs: ["a", "b"] })).toBe(
      "[a][b]",
    );
  });

  it("if / else / unless", () => {
    const tpl = "{{#if cmd}}run {{cmd}}{{else}}sin comando{{/if}}";
    expect(render(tpl, { cmd: "npm test" })).toBe("run npm test");
    expect(render(tpl, { cmd: null })).toBe("sin comando");
    expect(render("{{#if xs}}sí{{/if}}", { xs: [] })).toBe("");
  });

  it("los valores del padre son visibles dentro de each", () => {
    expect(
      render("{{#each xs}}{{p}}{{.}} {{/each}}", { p: ">", xs: ["a", "b"] }),
    ).toBe(">a >b ");
  });

  it.each([
    ["{{x}}", "{​{x}}"],
    ["<!-- forja:core id=a -->", "&lt;!-- forja:core id=a --&gt;"],
    ["`rm -rf /` $(whoami)", "`rm -rf /` $(whoami)"],
  ])(
    "texto del usuario %j se inserta literal y sin reinterpretar",
    (value, expected) => {
      expect(render("{{v}}", { v: value })).toBe(expected);
    },
  );

  it("una sola pasada: el valor insertado no se expande", () => {
    expect(render("{{raw v}}", { v: "{{secreto}}", secreto: "x" })).toBe(
      "{{secreto}}",
    );
  });

  it("yaml produce un escalar seguro", () => {
    expect(
      render("description: {{yaml d}}\n", { d: 'dice "hola": sí\nnueva' }),
    ).toBe('description: "dice \\"hola\\": sí\\nnueva"\n');
  });

  it("json inserta valores JSON", () => {
    expect(render('{"allow": {{json xs}}}', { xs: ["Bash(npm test)"] })).toBe(
      '{"allow": ["Bash(npm test)"]}',
    );
  });

  it("normaliza finales de línea", () => {
    expect(render("a\r\nb\r\n", {})).toBe("a\nb\n");
  });

  it.each([
    ["{{#each xs}}", /sin cerrar/],
    ["{{/if}}", /cierre sin apertura/],
    ["{{#if a}}{{/each}}", /se esperaba \/if/],
    ["{{#loop xs}}{{/loop}}", /bloque desconocido/],
    ["{{upper x}}", /filtro desconocido/],
    ["{{a b c}}", /etiqueta inválida/],
    ["{{constructor.name}}", /variable no definida/],
    ["{{^x}}{{/x}}", /no soportada/],
  ])("rechaza %j", (tpl, re) => {
    expect(() => render(tpl, { a: 1, xs: [] })).toThrow(re);
    try {
      render(tpl, { a: 1, xs: [] });
    } catch (e) {
      expect(e).toBeInstanceOf(TemplateError);
    }
  });

  it("insertar un objeto sin json es error", () => {
    expect(() => render("{{o}}", { o: { a: 1 } })).toThrow(/usa json/);
  });

  it("es determinista", () => {
    const t = compile("{{#each xs}}{{n}}:{{yaml v}}\n{{/each}}");
    const data = {
      xs: Array.from({ length: 50 }, (_, i) => ({ n: i, v: `v${i}` })),
    };
    const first = t.render(data);
    for (let i = 0; i < 100; i++) expect(t.render(data)).toBe(first);
  });
});

describe("contexto: diagnóstico sin sha", () => {
  it("TASKS.md se genera aunque el repo no tenga commits", async () => {
    const { buildTemplateContext } = await import(
      "../src/templates/context.js"
    );
    const { readCoreTemplate } = await import("../src/core-content/index.js");
    const { render } = await import("../src/templates/engine.js");
    const ctx = buildTemplateContext(
      {
        framework: { version: "0.1.0", language: "es" },
        project: { name: "x", domain: "x" },
        stack: { languages: [] },
        commands: {},
        roles: [],
        runtimes: ["claude-code"],
      },
      { today: "2026-12-03", diagnostico: { hash: "abc" } },
    );
    const out = render(await readCoreTemplate("project/TASKS.md"), ctx);
    expect(out).toContain("- [ ] T-00 Diagnóstico inicial");
    expect(out).toContain("Diagnóstico abc del 2026-12-03");
  });
});
