import { describe, expect, it } from "vitest";
import { compile, render, TemplateError } from "../src/templates/engine.js";

describe("template engine", () => {
  it("substitutes nested paths", () => {
    expect(render("# {{project.name}}\n", { project: { name: "game" } })).toBe(
      "# game\n",
    );
  });

  it("missing variable is an error with its line", () => {
    expect(() => render("a\n{{x.y}}\n", { x: {} })).toThrow(
      /line 2: undefined variable: x.y/,
    );
  });

  it("each with . , @index and @last; removes tag lines", () => {
    const tpl =
      "Roles:\n{{#each roles}}\n- {{@index}} {{id}}{{#unless @last}},{{/unless}}\n{{/each}}\nend\n";
    expect(render(tpl, { roles: [{ id: "a" }, { id: "b" }] })).toBe(
      "Roles:\n- 0 a,\n- 1 b\nend\n",
    );
  });

  it("@number counts from 01", () => {
    expect(
      render("{{#each xs}}RNF-{{@number}} {{/each}}", { xs: ["a", "b"] }),
    ).toBe("RNF-01 RNF-02 ");
  });

  it("each over a list of strings uses .", () => {
    expect(render("{{#each xs}}[{{.}}]{{/each}}", { xs: ["a", "b"] })).toBe(
      "[a][b]",
    );
  });

  it("if / else / unless", () => {
    const tpl = "{{#if cmd}}run {{cmd}}{{else}}no command{{/if}}";
    expect(render(tpl, { cmd: "npm test" })).toBe("run npm test");
    expect(render(tpl, { cmd: null })).toBe("no command");
    expect(render("{{#if xs}}yes{{/if}}", { xs: [] })).toBe("");
  });

  it("parent values are visible inside each", () => {
    expect(
      render("{{#each xs}}{{p}}{{.}} {{/each}}", { p: ">", xs: ["a", "b"] }),
    ).toBe(">a >b ");
  });

  it.each([
    ["{{x}}", "{​{x}}"],
    ["<!-- forja:core id=a -->", "&lt;!-- forja:core id=a --&gt;"],
    ["`rm -rf /` $(whoami)", "`rm -rf /` $(whoami)"],
  ])(
    "user text %j is inserted literally and not reinterpreted",
    (value, expected) => {
      expect(render("{{v}}", { v: value })).toBe(expected);
    },
  );

  it("single pass: the inserted value is not expanded", () => {
    expect(render("{{raw v}}", { v: "{{secret}}", secret: "x" })).toBe(
      "{{secret}}",
    );
  });

  it("yaml produces a safe scalar", () => {
    expect(
      render("description: {{yaml d}}\n", { d: 'says "hi": yes\nnew' }),
    ).toBe('description: "says \\"hi\\": yes\\nnew"\n');
  });

  it("json inserts JSON values", () => {
    expect(render('{"allow": {{json xs}}}', { xs: ["Bash(npm test)"] })).toBe(
      '{"allow": ["Bash(npm test)"]}',
    );
  });

  it("normalizes line endings", () => {
    expect(render("a\r\nb\r\n", {})).toBe("a\nb\n");
  });

  it.each([
    ["{{#each xs}}", /not closed/],
    ["{{/if}}", /closing without opening/],
    ["{{#if a}}{{/each}}", /expected \/if/],
    ["{{#loop xs}}{{/loop}}", /unknown block/],
    ["{{upper x}}", /unknown filter/],
    ["{{a b c}}", /invalid tag/],
    ["{{constructor.name}}", /undefined variable/],
    ["{{^x}}{{/x}}", /not supported/],
  ])("rejects %j", (tpl, re) => {
    expect(() => render(tpl, { a: 1, xs: [] })).toThrow(re);
    try {
      render(tpl, { a: 1, xs: [] });
    } catch (e) {
      expect(e).toBeInstanceOf(TemplateError);
    }
  });

  it("inserting an object without json is an error", () => {
    expect(() => render("{{o}}", { o: { a: 1 } })).toThrow(/use json/);
  });

  it("is deterministic", () => {
    const t = compile("{{#each xs}}{{n}}:{{yaml v}}\n{{/each}}");
    const data = {
      xs: Array.from({ length: 50 }, (_, i) => ({ n: i, v: `v${i}` })),
    };
    const first = t.render(data);
    for (let i = 0; i < 100; i++) expect(t.render(data)).toBe(first);
  });
});

describe("context: diagnosis without sha", () => {
  it("TASKS.md is generated even if the repo has no commits", async () => {
    const { buildTemplateContext } = await import(
      "../src/templates/context.js"
    );
    const { readCoreTemplate } = await import("../src/core-content/index.js");
    const { render } = await import("../src/templates/engine.js");
    const ctx = buildTemplateContext(
      {
        framework: { version: "0.1.0", language: "en" },
        project: { name: "x", domain: "x" },
        stack: { languages: [] },
        commands: {},
        roles: [],
        runtimes: ["claude-code"],
      },
      { today: "2026-12-03", diagnosis: { hash: "abc" } },
    );
    const out = render(await readCoreTemplate("project/TASKS.md"), ctx);
    expect(out).toContain("- [ ] T-00 Initial diagnosis");
    expect(out).toContain("Diagnosis abc from 2026-12-03");
  });
});
