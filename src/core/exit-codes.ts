/** Códigos de salida comunes a todos los comandos (SPEC §7). */
export const ExitCode = {
  /** OK / doctor en verde. */
  Ok: 0,
  /** Hallazgos: doctor en rojo. */
  Findings: 1,
  /** Error de uso o de entorno. */
  Usage: 2,
} as const;

export type ExitCode = (typeof ExitCode)[keyof typeof ExitCode];
