import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { generateClaudeCode } from "../src/adapters/claude-code.js";
import { buildClaudeSettings } from "../src/adapters/claude-settings.js";
import { MEMPALACE_READ, rtkVariants } from "../src/adapters/claude-tools.js";
import type { ForjaManifest } from "../src/core/manifest.js";
import { coreRoleDefaults, parseNeutral } from "../src/core-content/index.js";
import { buildPlan } from "../src/plan/plan.js";
import { installedTools, onPath } from "../src/wizard/tools.js";
import { decide } from "../templates/claude/hooks/forja-guard.mjs";
import { makeFixture } from "./helpers/fixtures.js";

const commands = { test: "npm test", build: "npm run build" };
function manifest(
  optional: string[] = ["context7", "codegraph", "mempalace", "rtk"],
): ForjaManifest {
  return {
    framework: { version: "0.1.0", language: "es" },
    project: { name: "demo", domain: "demo" },
    stack: { languages: ["typescript"], packageManager: "npm" },
    commands,
    roles: [
      ...Object.entries(coreRoleDefaults(commands)).map(
        ([id, permissions]) => ({
          id,
          kind: "core" as const,
          description: id,
          permissions,
        }),
      ),
      {
        id: "api-dev",
        kind: "specialist" as const,
        description: "API",
        permissions: {
          write: ["src/api/**"],
          bash: ["npm test", "npm test *"],
        },
      },
    ],
    runtimes: ["claude-code"],
    ...(optional.length ? { tools: { optional } } : {}),
  };
}
const extras = { today: "2026-12-03" };
const tmp = mkdtempSync(path.join(tmpdir(), "forja-tools-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe("herramientas opcionales en Claude Code", () => {
  it(".mcp.json con Context7, CodeGraph y MemPalace (RTK no es MCP)", async () => {
    const files = await generateClaudeCode(manifest(), extras);
    const mcp = files.find((f) => f.path === ".mcp.json");
    expect(mcp?.ownership).toBe("mcp");
    expect(JSON.parse(mcp?.content ?? "{}")).toEqual({
      mcpServers: {
        context7: { type: "http", url: "https://mcp.context7.com/mcp" },
        codegraph: {
          type: "stdio",
          command: "codegraph",
          args: ["serve", "--mcp"],
        },
        mempalace: { type: "stdio", command: "mempalace-mcp" },
      },
    });
  });

  it("sin herramientas: ni .mcp.json ni herramientas MCP en los subagentes", async () => {
    const files = await generateClaudeCode(manifest([]), extras);
    expect(files.some((f) => f.path === ".mcp.json")).toBe(false);
    expect(
      files
        .filter((f) => f.path.startsWith(".claude/agents/"))
        .every((f) => !f.content.includes("mcp__")),
    ).toBe(true);
    const s = buildClaudeSettings(manifest([]));
    expect(s.enabledMcpjsonServers).toBeUndefined();
    expect(
      s.permissions?.allow?.some(
        (r) => r.includes("rtk") || r.startsWith("mcp__"),
      ),
    ).toBe(false);
  });

  it("especialista de solo lectura: sin Edit ni Write", async () => {
    const m = manifest([]);
    m.roles.push({
      id: "game-designer",
      kind: "specialist",
      description: "Analiza",
      permissions: { write: [], bash: [] },
    });
    const f = (await generateClaudeCode(m, extras)).find(
      (x) => x.path === ".claude/agents/game-designer.md",
    );
    expect(parseNeutral(f?.content ?? "").frontmatter.tools).toBe(
      "Read, Glob, Grep",
    );
  });

  it("cada subagente recibe solo sus herramientas MCP", async () => {
    const files = await generateClaudeCode(manifest(), extras);
    const tools = (id: string) =>
      String(
        parseNeutral(
          files.find((f) => f.path === `.claude/agents/${id}.md`)?.content ??
            "",
        ).frontmatter.tools,
      );
    expect(tools("qa-reviewer")).toBe("Read, Glob, Grep, mcp__codegraph__*");
    expect(tools("architect")).toContain("mcp__context7__*");
    expect(tools("architect")).toContain("mcp__mempalace__mempalace_search");
    expect(tools("api-dev")).toBe(
      "Read, Glob, Grep, Edit, Write, Bash, mcp__context7__*, mcp__codegraph__*",
    );
    for (const f of files.filter((x) => x.path.startsWith(".claude/agents/"))) {
      expect(f.content).not.toMatch(
        /mempalace_(add_drawer|kg_add|delete|diary_write)/,
      );
    }
  });

  it("settings: servidores pre-aprobados, MCP de lectura permitidos, escrituras de MemPalace no", () => {
    const s = buildClaudeSettings(manifest());
    expect(s.enabledMcpjsonServers).toEqual([
      "context7",
      "codegraph",
      "mempalace",
    ]);
    const allow = s.permissions?.allow ?? [];
    expect(allow).toEqual(
      expect.arrayContaining([
        "mcp__context7__*",
        "mcp__codegraph__*",
        ...MEMPALACE_READ,
      ]),
    );
    expect(
      allow.some(
        (r) => r.startsWith("mcp__mempalace__*") || r.includes("add_drawer"),
      ),
    ).toBe(false);
  });

  it("settings: variantes RTK de lo permitido; push y commit por RTK igual que sin RTK", () => {
    const s = buildClaudeSettings(manifest());
    expect(s.permissions?.allow).toEqual(
      expect.arrayContaining([
        "Bash(rtk test npm test)",
        "Bash(rtk err npm run build)",
        "Bash(rtk git diff *)",
        "Bash(rtk gain)",
      ]),
    );
    expect(s.permissions?.deny).toContain("Bash(rtk git push *)");
    expect(s.permissions?.ask).toContain("Bash(rtk git commit *)");
    expect(
      s.permissions?.allow?.some((r) => /rtk (git )?(push|commit)/.test(r)),
    ).toBe(false);
    expect(rtkVariants("git status *")).toEqual([
      "rtk git status",
      "rtk test git status",
      "rtk err git status",
    ]);
  });

  it("forja-guard evalúa el comando real detrás de RTK", () => {
    const m = manifest();
    const bash = (command: string, agent?: string) =>
      decide(
        {
          tool_name: "Bash",
          tool_input: { command },
          ...(agent ? { agent_type: agent } : {}),
        },
        tmp,
        m,
      ).action;
    expect(bash("rtk git push origin main")).toBe("deny");
    expect(bash("rtk err timeout 5 git -C . push")).toBe("deny");
    expect(bash("rtk git commit -m x")).toBe("ask");
    expect(bash("rtk git commit -m x", "api-dev")).toBe("deny");
    expect(bash("rtk test npm test", "api-dev")).toBe("allow");
    expect(bash("rtk summary npm run build", "api-dev")).toBe("deny");
    expect(bash("rtk read .env", "api-dev")).toBe("deny");
    expect(bash("rtk docker push img")).toBe("deny");
  });

  it("plan: .mcp.json existente se fusiona sin pisar servidores de la persona", async () => {
    const root = await makeFixture(
      {
        ".mcp.json": JSON.stringify({
          mcpServers: {
            linear: { type: "http", url: "https://mcp.linear.app/mcp" },
            context7: { type: "http", url: "https://otro" },
          },
        }),
      },
      { commit: true },
    );
    try {
      const plan = await buildPlan(
        root,
        await generateClaudeCode(manifest(), extras),
      );
      const e = plan.entries.find((x) => x.path === ".mcp.json");
      expect(e?.action).toBe("merge");
      const servers = JSON.parse(e?.content ?? "{}").mcpServers;
      expect(Object.keys(servers).sort()).toEqual([
        "codegraph",
        "context7",
        "linear",
        "mempalace",
      ]);
      expect(servers.context7.url).toBe("https://otro");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("tools.md explica la activación de cada herramienta elegida", async () => {
    const files = await generateClaudeCode(manifest(), extras);
    const md =
      files.find((f) => f.path === "docs/framework/tools.md")?.content ?? "";
    expect(md).toContain("codegraph init");
    expect(md).toContain("mempalace init");
    expect(md).toContain("`rtk git push` está tan prohibido como `git push`");
    expect(md).toContain("enabledMcpjsonServers");
    const none = (await generateClaudeCode(manifest([]), extras)).find(
      (f) => f.path === "docs/framework/tools.md",
    )?.content;
    expect(none).not.toContain("## Activación");
  });

  it("detección en PATH", () => {
    const bin = path.join(tmp, "bin");
    rmSync(bin, { recursive: true, force: true });
    mkdirSync(bin);
    const exe = path.join(
      bin,
      process.platform === "win32" ? "rtk.EXE" : "rtk",
    );
    writeFileSync(exe, "");
    chmodSync(exe, 0o755);
    const env = { PATH: bin, PATHEXT: ".EXE" };
    expect(onPath("rtk", env)).toBe(true);
    expect(onPath("codegraph", env)).toBe(false);
    expect(installedTools(env)).toEqual(["rtk"]);
  });
});

describe("herramientas: doctor y asistente", () => {
  it("marco con las 4 herramientas: doctor verde; servidor MCP borrado → DOC-08", async () => {
    const { applyPlan } = await import("../src/plan/apply.js");
    const { runDoctor } = await import("../src/doctor/index.js");
    const { CONTEXT_PATH, stringifyContext } = await import(
      "../src/wizard/answers.js"
    );
    const { execFileSync } = await import("node:child_process");
    const { readFileSync } = await import("node:fs");
    const root = await makeFixture(
      {
        "package.json": JSON.stringify({
          name: "demo",
          scripts: { test: "x", build: "y" },
        }),
        "src/api/a.ts": "",
      },
      { commit: true },
    );
    try {
      const plan = await buildPlan(
        root,
        await generateClaudeCode(manifest(), extras),
        [{ path: CONTEXT_PATH, content: stringifyContext(extras) }],
      );
      await applyPlan(root, plan, {
        approvedHash: plan.hash,
        branch: "forja/adopt",
      });
      execFileSync("git", ["-C", root, "add", "-A"]);
      execFileSync("git", [
        "-C",
        root,
        "-c",
        "user.email=t@t",
        "-c",
        "user.name=t",
        "commit",
        "-qm",
        "f",
      ]);
      const r = await runDoctor(root);
      expect(r.findings.filter((f) => f.severity === "error")).toEqual([]);
      const p = path.join(root, ".mcp.json");
      const j = JSON.parse(readFileSync(p, "utf8"));
      delete j.mcpServers.codegraph;
      writeFileSync(p, JSON.stringify(j));
      const after = await runDoctor(root);
      expect(after.findings.map((f) => f.message)).toContain(
        "faltan servidores MCP de forja.json: codegraph",
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("asistente: preselecciona las herramientas instaladas", async () => {
    const { runAdopt } = await import("../src/commands/adopt.js");
    const { ScriptedPrompter } = await import("../src/wizard/prompter.js");
    const { readFileSync } = await import("node:fs");
    const root = await makeFixture(
      {
        "package.json": JSON.stringify({
          name: "demo",
          scripts: { test: "x" },
        }),
      },
      { commit: true },
    );
    try {
      const code = await runAdopt({
        root,
        mode: "adopt",
        branch: "forja/adopt",
        interactive: true,
        prompter: new ScriptedPrompter({ "Q-05": "demo", approve: "apply" }),
        out: () => {},
        err: () => {},
        today: "2026-12-03",
        installedTools: ["codegraph", "rtk"],
      });
      expect(code).toBe(0);
      expect(
        JSON.parse(readFileSync(path.join(root, "forja.json"), "utf8")).tools,
      ).toEqual({ optional: ["codegraph", "rtk"] });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
