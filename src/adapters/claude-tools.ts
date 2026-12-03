/**
 * Herramientas opcionales en Claude Code (SPEC §6.1, Q-12): servidores MCP del proyecto,
 * herramientas MCP por rol y variantes RTK de los comandos permitidos.
 */

export type OptionalTool = "context7" | "codegraph" | "mempalace" | "rtk";

export const MCP_PATH = ".mcp.json";

export interface McpServer {
  type?: string;
  url?: string;
  command?: string;
  args?: string[];
  [k: string]: unknown;
}

/** Servidores MCP (mismos que usa reference project en OpenCode). RTK no es MCP: es un proxy de shell. */
export const MCP_SERVERS: Partial<Record<OptionalTool, McpServer>> = {
  context7: { type: "http", url: "https://mcp.context7.com/mcp" },
  codegraph: { type: "stdio", command: "codegraph", args: ["serve", "--mcp"] },
  mempalace: { type: "stdio", command: "mempalace-mcp" },
};

/** Herramientas de MemPalace que solo leen; las que escriben quedan con confirmación. */
export const MEMPALACE_READ = [
  "mempalace_search",
  "mempalace_status",
  "mempalace_get_drawer",
  "mempalace_get_drawers",
  "mempalace_list_drawers",
  "mempalace_list_wings",
  "mempalace_list_rooms",
  "mempalace_get_taxonomy",
  "mempalace_check_duplicate",
  "mempalace_kg_query",
  "mempalace_kg_timeline",
  "mempalace_kg_stats",
  "mempalace_traverse",
  "mempalace_find_tunnels",
  "mempalace_follow_tunnels",
  "mempalace_graph_stats",
  "mempalace_diary_read",
].map((t) => `mcp__mempalace__${t}`);

/** Permisos MCP de solo lectura que se permiten sin preguntar. */
export function mcpAllowRules(enabled: ReadonlySet<string>): string[] {
  return [
    ...(enabled.has("context7") ? ["mcp__context7__*"] : []),
    ...(enabled.has("codegraph") ? ["mcp__codegraph__*"] : []),
    ...(enabled.has("mempalace") ? MEMPALACE_READ : []),
  ];
}

/** Qué rol recibe qué herramienta MCP. Especialistas: Context7 y CodeGraph. */
const ROLE_TOOLS: Record<string, OptionalTool[]> = {
  "requirement-analyst": ["codegraph", "mempalace"],
  architect: ["context7", "codegraph", "mempalace"],
  "qa-reviewer": ["codegraph"],
  "security-auditor": ["context7", "codegraph"],
};
const SPECIALIST_TOOLS: OptionalTool[] = ["context7", "codegraph"];

export function mcpToolsFor(
  roleId: string,
  kind: "core" | "specialist",
  enabled: ReadonlySet<string>,
): string[] {
  const wanted =
    kind === "specialist" ? SPECIALIST_TOOLS : (ROLE_TOOLS[roleId] ?? []);
  return wanted
    .filter((t) => enabled.has(t))
    .flatMap((t) => (t === "mempalace" ? MEMPALACE_READ : [`mcp__${t}__*`]));
}

export function enabledMcpServers(
  enabled: ReadonlySet<string>,
): OptionalTool[] {
  return (Object.keys(MCP_SERVERS) as OptionalTool[]).filter((t) =>
    enabled.has(t),
  );
}

/** `.mcp.json` con los servidores elegidos. */
export function buildMcpConfig(
  enabled: ReadonlySet<string>,
): { mcpServers: Record<string, McpServer> } | null {
  const names = enabledMcpServers(enabled);
  if (!names.length) return null;
  return {
    mcpServers: Object.fromEntries(
      names.map((n) => [n, MCP_SERVERS[n] as McpServer]),
    ),
  };
}

/** Fusión: añade servidores que falten; si la persona ya configuró uno con ese nombre, se respeta el suyo. */
export function mergeMcpConfig(
  existing: {
    mcpServers?: Record<string, McpServer>;
    [k: string]: unknown;
  } | null,
  generated: { mcpServers: Record<string, McpServer> },
): { mcpServers: Record<string, McpServer>; [k: string]: unknown } {
  if (!existing) return generated;
  return {
    ...existing,
    mcpServers: { ...generated.mcpServers, ...(existing.mcpServers ?? {}) },
  };
}

const RTK_PROXIES = new Set([
  "git",
  "gh",
  "pnpm",
  "docker",
  "kubectl",
  "aws",
  "psql",
  "dotnet",
]);

/** Variantes RTK de un comando permitido: `rtk test <c>`, `rtk err <c>` y, si es un proxy, `rtk <c>`. */
export function rtkVariants(cmd: string): string[] {
  const c = cmd.trim().replace(/ \*$|:\*$/, "");
  const first = c.split(/\s+/)[0] ?? "";
  return [
    ...(RTK_PROXIES.has(first) ? [`rtk ${c}`] : []),
    `rtk test ${c}`,
    `rtk err ${c}`,
  ];
}

/** Utilidades RTK de solo lectura permitidas siempre que RTK esté activo. */
export const RTK_READ_ONLY = [
  "rtk gain",
  "rtk ls",
  "rtk tree",
  "rtk grep",
  "rtk rg",
  "rtk find",
  "rtk wc",
  "rtk deps",
];
