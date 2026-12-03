/** Exit codes shared by every command (SPEC §7). */
export const ExitCode = {
  /** OK / doctor green. */
  Ok: 0,
  /** Findings: doctor red. */
  Findings: 1,
  /** Usage or environment error. */
  Usage: 2,
} as const;

export type ExitCode = (typeof ExitCode)[keyof typeof ExitCode];
