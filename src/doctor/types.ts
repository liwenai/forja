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

export type Severity = "error" | "aviso";

export interface Finding {
  check: CheckId;
  severity: Severity;
  file?: string;
  line?: number;
  message: string;
}

export const CHECKS: Record<CheckId, { title: string; severity: Severity }> = {
  "DOC-01": {
    title: "forja.json válido y versión del marco conocida",
    severity: "error",
  },
  "DOC-02": {
    title: "Referencias rotas en documentos del marco",
    severity: "error",
  },
  "DOC-03": { title: "IDs huérfanos o duplicados", severity: "error" },
  "DOC-04": { title: "Tareas [x] sin evidencia válida", severity: "error" },
  "DOC-05": { title: "Permisos excesivos", severity: "error" },
  "DOC-06": {
    title: "Releases sin veredicto o con SHA incompleto",
    severity: "error",
  },
  "DOC-07": {
    title: "Comandos de forja.json que no existen",
    severity: "error",
  },
  "DOC-08": {
    title: "Derivados desincronizados con forja.json",
    severity: "error",
  },
  "DOC-09": {
    title: "Marcadores desbalanceados o duplicados",
    severity: "error",
  },
  "DOC-10": { title: "Bloques del núcleo modificados", severity: "aviso" },
  "DOC-11": {
    title: "Features incompletas o cerradas sin veredicto",
    severity: "error",
  },
  "DOC-12": { title: "Posibles secretos versionados", severity: "aviso" },
  "DOC-13": {
    title: "Frontmatter de subagentes y skills inválido",
    severity: "error",
  },
};

/** Estado del repo que comparten los checks. Lecturas cacheadas; nunca escribe. */
export interface DoctorContext {
  root: string;
  files: string[];
  fileSet: Set<string>;
  read(path: string): Promise<string | null>;
  /** forja.json si existe y pasa el esquema; null en otro caso. */
  manifest: ForjaManifest | null;
}

export type Check = (ctx: DoctorContext) => Promise<Finding[]>;

/** Línea (1-based) de la primera aparición de `needle`, o undefined. */
export function lineOf(text: string, needle: string): number | undefined {
  const i = text.indexOf(needle);
  return i === -1 ? undefined : text.slice(0, i).split("\n").length;
}

/** Líneas fuera de bloques de código (``` o ~~~), con su número. */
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
