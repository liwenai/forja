#!/usr/bin/env node
// Forja · Puerta 2 · chequeo de seguridad determinista (SPEC §9.2, RF-27).
// Sin dependencias. Revisa las líneas añadidas respecto a HEAD (o --base <ref>) y los
// archivos nuevos sin rastrear:
//   - secretos (solo informa archivo, línea y tipo; nunca el valor)
//   - archivos .env añadidos
//   - si cambiaron dependencias, ejecuta commands.audit de forja.json
// Falso positivo: añade el comentario `forja-allow-secret` en esa línea.
// Salida: 0 sin hallazgos · 1 hallazgos · 2 error de entorno.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
const MAX_BYTES = 1024 * 1024;

const PATTERNS = [
  ["private-key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["aws-access-key", /\b(AKIA|ASIA)[0-9A-Z]{16}\b/],
  ["github-token", /\b(gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/],
  ["anthropic-key", /\bsk-ant-[A-Za-z0-9_-]{20,}\b/],
  ["openai-key", /\bsk-(proj-)?[A-Za-z0-9_-]{32,}\b/],
  ["slack-token", /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/],
  ["stripe-key", /\b[sr]k_(live|test)_[A-Za-z0-9]{20,}\b/],
  ["google-api-key", /\bAIza[0-9A-Za-z_-]{35}\b/],
  ["jwt", /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/],
];
const GENERIC =
  /\b[A-Za-z0-9_]*(?:SECRET|TOKEN|PASSWORD|PASSWD|API_?KEY)[A-Za-z0-9_]*\s*[:=]\s*["']?([^\s"'#]{8,})/gi;
const PLACEHOLDER =
  /^(x+|\*+|changeme|change_me|your[_-]|<.*>|\$\{.*\}|\$[A-Z_]+|example|placeholder|dummy|test|null|none|true|false|todo|replace)/i;
const DEP_FILES =
  /(^|\/)(package\.json|package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|requirements[^/]*\.txt|pyproject\.toml|poetry\.lock|uv\.lock|Pipfile(\.lock)?|Cargo\.(toml|lock)|go\.(mod|sum)|Gemfile(\.lock)?|composer\.(json|lock))$/;
const ENV_FILE = /(^|\/)\.env(\.[^/]+)?$/;
const ENV_TEMPLATE = /\.(example|sample|template|dist|defaults)$/;

function looksLikeSecret(value) {
  if (PLACEHOLDER.test(value)) return false;
  if (!/^[A-Za-z0-9_\-+/=]{12,}$/.test(value)) return false;
  if (/^[A-Z][A-Z0-9_]*$/.test(value)) return false;
  return [/[a-z]/, /[A-Z]/, /[0-9]/].filter((re) => re.test(value)).length >= 2;
}

function scanLine(text) {
  if (text.includes("forja-allow-secret")) return [];
  const kinds = [];
  for (const [kind, re] of PATTERNS) if (re.test(text)) kinds.push(kind);
  for (const m of text.matchAll(GENERIC)) {
    if (looksLikeSecret(m[1] ?? "")) {
      kinds.push("generic-secret");
      break;
    }
  }
  return kinds;
}

function git(args) {
  return execFileSync("git", args, {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", LC_ALL: "C" },
  });
}

function main() {
  const argv = process.argv.slice(2);
  const baseIdx = argv.indexOf("--base");
  let root;
  try {
    root = git(["rev-parse", "--show-toplevel"]).trim();
  } catch {
    console.error("check-security: no es un repositorio git");
    return 2;
  }
  process.chdir(root);

  let base = baseIdx >= 0 ? argv[baseIdx + 1] : "HEAD";
  if (!base) {
    console.error("check-security: falta el valor de --base");
    return 2;
  }
  try {
    git(["rev-parse", "--verify", "--quiet", `${base}^{commit}`]);
  } catch {
    if (baseIdx >= 0) {
      console.error(`check-security: referencia desconocida: ${base}`);
      return 2;
    }
    base = EMPTY_TREE; // repo sin commits
  }

  const findings = [];
  const changed = new Set();

  const diff = git(["diff", "--no-color", "--no-ext-diff", "--unified=0", "--no-renames", base, "--"]);
  let file = null;
  let line = 0;
  for (const raw of diff.split("\n")) {
    if (raw.startsWith("+++ ")) {
      file = raw === "+++ /dev/null" ? null : raw.slice(6);
      if (file) changed.add(file);
    } else if (raw.startsWith("--- a/")) {
      changed.add(raw.slice(6));
    } else if (raw.startsWith("@@")) {
      const m = /\+(\d+)/.exec(raw);
      line = m ? Number(m[1]) : 0;
    } else if (file && raw.startsWith("+")) {
      for (const kind of scanLine(raw.slice(1))) findings.push({ file, line, kind });
      line++;
    }
  }

  const untracked = git(["ls-files", "-z", "--others", "--exclude-standard"]).split("\0").filter(Boolean);
  for (const f of untracked) {
    changed.add(f);
    const abs = path.join(root, f);
    try {
      if (statSync(abs).size > MAX_BYTES) continue;
    } catch {
      continue;
    }
    const buf = readFileSync(abs);
    if (buf.includes(0)) continue;
    buf
      .toString("utf8")
      .split("\n")
      .forEach((text, i) => {
        for (const kind of scanLine(text)) findings.push({ file: f, line: i + 1, kind });
      });
  }

  for (const f of changed) {
    if (ENV_FILE.test(f) && !ENV_TEMPLATE.test(f) && existsSync(path.join(root, f))) {
      findings.push({ file: f, line: 1, kind: "env-file" });
    }
  }

  let auditFailed = false;
  const depsChanged = [...changed].filter((f) => DEP_FILES.test(f));
  if (depsChanged.length) {
    let audit = null;
    try {
      audit = JSON.parse(readFileSync(path.join(root, "forja.json"), "utf8"))?.commands?.audit ?? null;
    } catch {
      audit = null;
    }
    if (!audit) {
      console.log(`aviso: cambiaron dependencias (${depsChanged.join(", ")}) y forja.json no define commands.audit`);
    } else {
      const [cmd, ...args] = audit.split(/\s+/);
      console.log(`dependencias cambiadas: ejecutando ${audit}`);
      const r = spawnSync(cmd, args, { stdio: "inherit", shell: process.platform === "win32" });
      if (r.status !== 0) {
        auditFailed = true;
        console.log(`auditoría de dependencias: exit ${r.status ?? "?"}`);
      }
    }
  }

  findings.sort((a, b) => (a.file < b.file ? -1 : a.file > b.file ? 1 : a.line - b.line));
  for (const f of findings) console.log(`${f.file}:${f.line} posible secreto (${f.kind})`);

  if (findings.length || auditFailed) {
    console.log(`Puerta 2 · seguridad: ROJO (${findings.length} hallazgo(s)${auditFailed ? ", auditoría fallida" : ""})`);
    return 1;
  }
  console.log("Puerta 2 · seguridad: verde");
  return 0;
}

process.exitCode = main();
