import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Output, shouldUseColor } from "../src/core/output.js";
import { resolveInside, toRepoPath } from "../src/core/paths.js";
import { REDACTED, redact } from "../src/core/redact.js";
import { scratchDir, sessionDir } from "../src/core/temp.js";
import { hashTree } from "../src/core/tree-hash.js";
import {
  type Plan,
  planHash,
  UnapprovedPlanError,
  Writer,
} from "../src/core/writer.js";

// Fake values built at runtime: they never appear as literals in the repo (avoids scanner alerts).
const FAKE_AWS = ["AKIA", "Q7ZK3M2N", "X4V8R1PT"].join("");
const FAKE_GENERIC = ["s3cr3t", "Value", "Real", "42"].join("");

let root: string;

beforeEach(async () => {
  root = await scratchDir("forja-test-");
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

async function put(rel: string, content: string): Promise<void> {
  const abs = path.join(root, ...rel.split("/"));
  await mkdir(path.dirname(abs), { recursive: true });
  await writeFile(abs, content);
}

describe("paths", () => {
  it("normalizes to paths with /", () => {
    expect(toRepoPath(root, path.join(root, "a", "b.md"))).toBe("a/b.md");
  });

  it.each([
    ["../x"],
    ["a/../../x"],
    ["/etc/hosts"],
    ["C:/x"],
    ["."],
    [""],
    ["a\0b"],
  ])("resolveInside rejects %j", (p) => {
    expect(() => resolveInside(root, p)).toThrow();
  });

  it("resolveInside accepts internal paths and backslashes", () => {
    expect(resolveInside(root, "a\\b.md")).toBe(path.join(root, "a", "b.md"));
  });
});

describe("hashTree", () => {
  it("is stable and independent of creation order", async () => {
    await put("b.txt", "2");
    await put("a/x.txt", "1");
    const h1 = await hashTree(root);
    const other = await scratchDir("forja-test-");
    try {
      await mkdir(path.join(other, "a"));
      await writeFile(path.join(other, "a", "x.txt"), "1");
      await writeFile(path.join(other, "b.txt"), "2");
      expect(await hashTree(other)).toBe(h1);
    } finally {
      await rm(other, { recursive: true, force: true });
    }
  });

  it("changes if a byte or a path changes", async () => {
    await put("a.txt", "1");
    const h1 = await hashTree(root);
    await put("a.txt", "2");
    const h2 = await hashTree(root);
    expect(h2).not.toBe(h1);
    await put("b.txt", "");
    expect(await hashTree(root)).not.toBe(h2);
  });

  it("ignores .git and node_modules", async () => {
    await put("a.txt", "1");
    const h1 = await hashTree(root);
    await put(".git/HEAD", "ref");
    await put("node_modules/x/index.js", "x");
    expect(await hashTree(root)).toBe(h1);
  });
});

describe("Writer", () => {
  const plan: Plan = {
    files: [
      { path: "AGENTS.md", action: "create", content: "# core\n" },
      {
        path: ".claude/agents/qa-reviewer.md",
        action: "create",
        content: "---\nname: qa-reviewer\n---\n",
      },
      { path: "README.md", action: "respect", content: "" },
    ],
  };

  it("without an approved plan nothing is written", async () => {
    const before = await hashTree(root);
    expect(() => Writer.approve(root, plan, undefined)).toThrow(
      UnapprovedPlanError,
    );
    expect(await hashTree(root)).toBe(before);
  });

  it("rejects a plan modified after approval", () => {
    const approved = planHash(plan);
    const tampered: Plan = {
      files: plan.files.map((f) =>
        f.path === "AGENTS.md" ? { ...f, content: "other" } : f,
      ),
    };
    expect(() => Writer.approve(root, tampered, approved)).toThrow(
      /changed since it was approved/,
    );
  });

  it("rejects paths outside the repo even if the hash matches", () => {
    const evil: Plan = {
      files: [{ path: "../outside.md", action: "create", content: "x" }],
    };
    expect(() => Writer.approve(root, evil, planHash(evil))).toThrow(
      /outside the repository/,
    );
  });

  it("writes create/merge and honors respect", async () => {
    await put("README.md", "mine");
    const written = await Writer.approve(root, plan, planHash(plan)).apply();
    expect(written).toEqual(["AGENTS.md", ".claude/agents/qa-reviewer.md"]);
    expect(await readFile(path.join(root, "AGENTS.md"), "utf8")).toBe(
      "# core\n",
    );
    expect(await readFile(path.join(root, "README.md"), "utf8")).toBe("mine");
  });

  it("the hash does not depend on file order", () => {
    expect(planHash({ files: [...plan.files].reverse() })).toBe(planHash(plan));
  });
});

describe("sessionDir", () => {
  it("lives outside the repo and is stable per repo", async () => {
    const a = await sessionDir(root);
    const b = await sessionDir(root);
    expect(a).toBe(b);
    expect(path.relative(root, a).startsWith("..")).toBe(true);
    expect(existsSync(a)).toBe(true);
    await rm(a, { recursive: true, force: true });
  });

  it("refuses to create the temp folder inside the repo", async () => {
    await expect(sessionDir(root, root)).rejects.toThrow(
      /inside the repository/,
    );
  });
});

describe("output and redaction", () => {
  it("NO_COLOR disables color even with a TTY", () => {
    expect(shouldUseColor({ NO_COLOR: "1" }, true)).toBe(false);
    expect(shouldUseColor({}, false)).toBe(false);
    expect(shouldUseColor({}, true)).toBe(true);
    expect(shouldUseColor({ FORCE_COLOR: "1" }, false)).toBe(true);
  });

  it("without color no ANSI sequences are emitted", () => {
    let buf = "";
    const out = new Output({ color: false, write: (t) => (buf += t) });
    out.line(out.style("green", "green"));
    expect(buf).toBe("green\n");
  });

  it.each([
    [FAKE_AWS],
    [`ghp_${"a".repeat(36)}`],
    [`sk-ant-${"b".repeat(30)}`],
    [
      [
        "-----BEGIN RSA",
        "PRIVATE KEY-----\nMIIE\n-----END RSA",
        "PRIVATE KEY-----",
      ].join(" "),
    ],
    [`xoxb-${"1".repeat(20)}`],
  ])("redacts %s", (secret) => {
    const out = redact(`value: ${secret} end`);
    expect(out).not.toContain(secret);
    expect(out).toContain(REDACTED);
  });

  it("redacts generic assignments keeping the name", () => {
    expect(redact(`API_KEY=${FAKE_GENERIC}`)).toBe(`API_KEY=${REDACTED}`);
  });

  it("Output always redacts", () => {
    let buf = "";
    new Output({ color: false, write: (t) => (buf += t) }).line(
      `token ${FAKE_AWS}`,
    );
    expect(buf).not.toContain("AKIA");
  });
});
