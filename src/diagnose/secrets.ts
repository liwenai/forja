import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { SECRET_PATTERNS } from "../core/redact.js";
import { basename } from "./files.js";

export interface SecretFinding {
  file: string;
  line: number;
  kind: string;
}

const MAX_BYTES = 1024 * 1024;
const ENV_FILE = /^\.env(\..+)?$/;
const ENV_TEMPLATE = /\.(example|sample|template|dist|defaults)$/;
const PLACEHOLDER =
  /^(x+|\*+|changeme|change_me|your[_-]|<.*>|\$\{.*\}|\$[A-Z_]+|example|placeholder|dummy|test|null|none|true|false|todo|replace)/i;
const SKIP_EXT =
  /\.(png|jpe?g|gif|webp|ico|pdf|zip|gz|tgz|woff2?|ttf|otf|mp[34]|wav|ogg|lock|lockb|min\.js|map|svg)$/i;

/** Valor con forma de secreto: sin sintaxis de código, ≥ 12 caracteres, mezcla de clases. */
export function looksLikeSecretValue(value: string): boolean {
  if (PLACEHOLDER.test(value)) return false;
  if (!/^[A-Za-z0-9_\-+/=]{12,}$/.test(value)) return false;
  if (/^[A-Z][A-Z0-9_]*$/.test(value)) return false; // referencia a otra variable
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/].filter((re) =>
    re.test(value),
  ).length;
  return classes >= 2;
}

function lineOf(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i++) if (text.charCodeAt(i) === 10) line++;
  return line;
}

/** Busca posibles secretos. Devuelve ruta, línea y tipo; nunca el valor (RNF-07). */
export async function detectSecrets(
  root: string,
  files: string[],
): Promise<SecretFinding[]> {
  const findings = new Map<string, SecretFinding>();
  const add = (f: SecretFinding) =>
    findings.set(`${f.file}:${f.line}:${f.kind}`, f);

  for (const file of files) {
    const name = basename(file);
    if (ENV_FILE.test(name) && !ENV_TEMPLATE.test(name))
      add({ file, line: 1, kind: "env-file" });
    if (SKIP_EXT.test(name)) continue;

    const abs = path.join(root, ...file.split("/"));
    let buf: Buffer;
    try {
      if ((await stat(abs)).size > MAX_BYTES) continue;
      buf = await readFile(abs);
    } catch {
      continue;
    }
    if (buf.includes(0)) continue; // binario
    const text = buf.toString("utf8");

    for (const { kind, re } of SECRET_PATTERNS) {
      re.lastIndex = 0;
      for (const m of text.matchAll(re)) {
        if (kind === "generic-secret" && !looksLikeSecretValue(m[2] ?? ""))
          continue;
        add({ file, line: lineOf(text, m.index ?? 0), kind });
      }
    }
  }

  return [...findings.values()].sort((a, b) =>
    a.file < b.file
      ? -1
      : a.file > b.file
        ? 1
        : a.line - b.line || (a.kind < b.kind ? -1 : 1),
  );
}
