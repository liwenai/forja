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
  it("splits text and blocks and serializes byte for byte", () => {
    const text = `# Title\n\n${core("cycle", "core\n")}\nmine\n${user("conv", "tabs\n")}end`;
    const doc = parseDocument(text);
    expect(doc.issues).toEqual([]);
    expect(blocksOf(doc).map((b) => `${b.kind}:${b.id}`)).toEqual([
      "core:cycle",
      "user:conv",
    ]);
    expect(blocksOf(doc)[0]?.attrs.version).toBe("0.1.0");
    expect(serialize(doc.segments)).toBe(text);
  });

  it("keeps CRLF", () => {
    const text =
      "a\r\n<!-- forja:core id=x -->\r\nb\r\n<!-- /forja:core -->\r\n";
    expect(serialize(parseDocument(text).segments)).toBe(text);
  });

  it("ignores markers inside code fences", () => {
    const text = `Example:\n\n\`\`\`markdown\n<!-- forja:core id=demo -->\nx\n\`\`\`\n`;
    const doc = parseDocument(text);
    expect(doc.issues).toEqual([]);
    expect(blocksOf(doc)).toEqual([]);
  });

  it.each([
    [`<!-- forja:core id=a -->\nx\n`, /not closed/],
    [`<!-- /forja:core -->\n`, /without opening/],
    [
      `<!-- forja:core id=a -->\n<!-- /forja:user -->\n`,
      /expected \/forja:core/,
    ],
    [`${core("a", "x\n")}${core("a", "y\n")}`, /duplicate id/],
    [`<!-- forja:core -->\nx\n<!-- /forja:core -->\n`, /missing or invalid id/],
    [
      `<!-- forja:core id=a -->\n<!-- forja:user id=b -->\n<!-- /forja:core -->\n`,
      /nested/,
    ],
    [`text <!-- forja:core id=a --> inline\n`, /malformed/],
  ])("detects invalid markers in %j", (text, re) => {
    const issues = parseDocument(text).issues;
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.map((i) => i.message).join("|")).toMatch(re);
  });
});

describe("mergeDocument", () => {
  const generated = `# Project\n\n${core("cycle", "v2\n")}\n${user("conv", "template\n")}`;

  it("creates if missing", () => {
    expect(mergeDocument("AGENTS.md", null, generated)).toEqual({
      action: "create",
      content: generated,
      conflicts: [],
    });
  });

  it("existing file without markers: kept intact as legacy", () => {
    const legacy = "# My rules\n\nUse tabs.\n<!-- comment -->";
    const r = mergeDocument("AGENTS.md", legacy, generated);
    expect(r.action).toBe("merge");
    expect(r.content.startsWith(generated)).toBe(true);
    const leg = blocksOf(parseDocument(r.content), "user").find(
      (b) => b.id === "legacy",
    );
    expect(leg?.content).toBe(`${legacy}\n`);
  });

  it("rewrites only core blocks; everything else stays byte for byte", () => {
    const existing = `My intro\n\n${core("cycle", "v1\n")}\nmy notes\n${user("conv", "my conventions\n")}tail`;
    const r = mergeDocument("AGENTS.md", existing, generated);
    expect(r.action).toBe("merge");
    expect(r.content).toBe(existing.replace("v1\n", "v2\n"));
  });

  it("idempotent: a second merge changes nothing", () => {
    const existing = `Intro\n${core("cycle", "v1\n")}`;
    const once = mergeDocument("AGENTS.md", existing, generated).content;
    const twice = mergeDocument("AGENTS.md", once, generated);
    expect(twice.action).toBe("respect");
    expect(twice.content).toBe(once);
  });

  it("appends new core blocks", () => {
    const gen2 = `${core("cycle", "v1\n")}${core("security", "s\n")}`;
    const r = mergeDocument(
      "AGENTS.md",
      `x\n${core("cycle", "v1\n")}mine`,
      gen2,
    );
    expect(r.content).toBe(
      `x\n${core("cycle", "v1\n")}mine\n\n${core("security", "s\n")}`,
    );
  });

  it("core block edited by the user: conflict and their version is kept", () => {
    const base = core("cycle", "v1\n");
    const existing = `${core("cycle", "v1 edited by hand\n")}`;
    const r = mergeDocument("AGENTS.md", existing, generated, base);
    expect(r.action).toBe("respect");
    expect(r.conflicts).toEqual([
      { id: "cycle", message: expect.stringMatching(/edited by hand/) },
    ]);
    expect(r.content).toBe(existing);
  });

  it("generated user blocks never overwrite existing ones", () => {
    const existing = `${user("conv", "mine\n")}`;
    const r = mergeDocument("AGENTS.md", existing, generated);
    expect(blocksOf(parseDocument(r.content), "user")[0]?.content).toBe(
      "mine\n",
    );
  });

  it("broken markers in the existing file: error, nothing is written", () => {
    expect(() =>
      mergeDocument("AGENTS.md", "<!-- forja:core id=a -->\n", generated),
    ).toThrow(MarkerError);
  });

  it("empty existing file: the generated one is used", () => {
    expect(mergeDocument("AGENTS.md", "  \n", generated).content).toBe(
      generated,
    );
  });
});
