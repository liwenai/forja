import type { ForjaManifest } from "../core/manifest.js";

export type CheckId =
  | "DOC-01"
  | "DOC-02"
  | "DOC-03"
  | "DOC-04"
  | "DOC-05"
  | "DOC-06"
  | "DOC-07"
  | "DOC-08"
  | "DOC-09"
  | "DOC-10"
  | "DOC-11"
  | "DOC-12"
  | "DOC-13";

export type Severity = "error" | "warning";

export interface Finding {
  check: CheckId;
  severity: Severity;
  file?: string;
  line?: number;
  message: string;
}

export const CHECKS: Record<CheckId, { title: string; severity: Severity }> = {
  "DOC-01": {
    title: "Valid forja.json and known framework version",
    severity: "error",
  },
  "DOC-02": {
    title: "Broken references in framework documents",
    severity: "error",
  },
  "DOC-03": { title: "Orphan or duplicate IDs", severity: "error" },
  "DOC-04": {
    title: "Tasks marked [x] without valid evidence",
    severity: "error",
  },
  "DOC-05": { title: "Excessive permissions", severity: "error" },
  "DOC-06": {
    title: "Releases without verdict or with incomplete SHA",
    severity: "error",
  },
  "DOC-07": {
    title: "forja.json commands that do not exist",
    severity: "error",
  },
  "DOC-08": {
    title: "Derived files out of sync with forja.json",
    severity: "error",
  },
  "DOC-09": {
    title: "Unbalanced or duplicate markers",
    severity: "error",
  },
  "DOC-10": { title: "Modified core blocks", severity: "warning" },
  "DOC-11": {
    title: "Incomplete features or features closed without verdict",
    severity: "error",
  },
  "DOC-12": { title: "Possible committed secrets", severity: "warning" },
  "DOC-13": {
    title: "Invalid subagent or skill frontmatter",
    severity: "error",
  },
};

/** Repository state shared by the checks. Cached reads; never writes. */
export interface DoctorContext {
  root: string;
  files: string[];
  fileSet: Set<string>;
  read(path: string): Promise<string | null>;
  /** forja.json if it exists and passes the schema; null otherwise. */
  manifest: ForjaManifest | null;
}

export type Check = (ctx: DoctorContext) => Promise<Finding[]>;

/** Line (1-based) of the first occurrence of `needle`, or undefined. */
export function lineOf(text: string, needle: string): number | undefined {
  const i = text.indexOf(needle);
  return i === -1 ? undefined : text.slice(0, i).split("\n").length;
}

/** Lines outside code fences (``` or ~~~), with their number. */
export function proseLines(
  text: string,
): Array<{ line: number; text: string }> {
  const out: Array<{ line: number; text: string }> = [];
  let fence: string | null = null;
  text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .forEach((t, i) => {
      const m = /^\s*(```|~~~)/.exec(t);
      if (m) {
        if (fence === null) fence = m[1] as string;
        else if (fence === m[1]) fence = null;
        return;
      }
      if (fence === null) out.push({ line: i + 1, text: t });
    });
  return out;
}
