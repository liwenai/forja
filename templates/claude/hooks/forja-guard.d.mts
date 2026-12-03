// Types for the tests; the hook ships as dependency-free JS.
export type GuardDecision = { action: "allow" | "deny" | "ask"; reason?: string };
export function decide(input: unknown, root: string, manifest: unknown): GuardDecision;
export function splitCommand(command: string): string[];
export function bashAllowed(cmd: string, pattern: string): boolean;
