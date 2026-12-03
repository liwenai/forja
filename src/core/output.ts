import { redact } from "./redact.js";

export interface OutputOptions {
  color?: boolean;
  write?: (text: string) => void;
}

/** Use color? Honors NO_COLOR and FORCE_COLOR; no TTY means no color. */
export function shouldUseColor(
  env: NodeJS.ProcessEnv = process.env,
  isTTY: boolean = Boolean(process.stdout.isTTY),
): boolean {
  if (env.NO_COLOR !== undefined && env.NO_COLOR !== "") return false;
  if (env.FORCE_COLOR !== undefined && env.FORCE_COLOR !== "0") return true;
  return isTTY;
}

const CODES = { red: 31, green: 32, yellow: 33, dim: 2, bold: 1 } as const;
export type Style = keyof typeof CODES;

/** CLI output: colors only when appropriate and always redacts secrets. */
export class Output {
  readonly color: boolean;
  private readonly sink: (text: string) => void;

  constructor(opts: OutputOptions = {}) {
    this.color = opts.color ?? shouldUseColor();
    this.sink = opts.write ?? ((t) => process.stdout.write(t));
  }

  style(text: string, style: Style): string {
    return this.color ? `\u001b[${CODES[style]}m${text}\u001b[0m` : text;
  }

  line(text = ""): void {
    this.sink(`${redact(text)}\n`);
  }
}
