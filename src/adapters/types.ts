/**
 * How each generated file is combined with what already exists in the repo (SPEC §5, §6.4):
 * - markers: Markdown with forja:core / forja:user blocks → block merge.
 * - owned:   core file owned by Forja → replaced unless edited by hand.
 * - seed:    project content → created only if missing; never touched afterwards.
 * - settings: runtime configuration JSON → union with what is there.
 * - mcp:     `.mcp.json` → adds missing servers, keeps the user's.
 */
export type Ownership = "markers" | "owned" | "seed" | "settings" | "mcp";

export interface GeneratedFile {
  path: string;
  content: string;
  ownership: Ownership;
}
