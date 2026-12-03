/**
 * Patrones de secretos comunes. Se usan para redactar salidas y, en el diagnóstico, para detectar.
 * Nunca se imprime ni se guarda el valor (RNF-07).
 */
export const SECRET_PATTERNS: ReadonlyArray<{ kind: string; re: RegExp }> = [
  {
    kind: "private-key",
    re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  },
  { kind: "aws-access-key", re: /\b(AKIA|ASIA)[0-9A-Z]{16}\b/g },
  {
    kind: "github-token",
    re: /\b(gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{60,})\b/g,
  },
  { kind: "anthropic-key", re: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g },
  { kind: "openai-key", re: /\bsk-(proj-)?[A-Za-z0-9_-]{32,}\b/g },
  { kind: "slack-token", re: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g },
  { kind: "stripe-key", re: /\b[sr]k_(live|test)_[A-Za-z0-9]{20,}\b/g },
  { kind: "google-api-key", re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  {
    kind: "jwt",
    re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g,
  },
  {
    kind: "generic-secret",
    re: /\b([A-Za-z0-9_]*(?:SECRET|TOKEN|PASSWORD|PASSWD|API_?KEY)[A-Za-z0-9_]*)\s*[:=]\s*["']?([^\s"'#]{8,})/gi,
  },
];

export const REDACTED = "[REDACTADO]";

/** Sustituye cualquier secreto reconocible por `[REDACTADO]`. */
export function redact(text: string): string {
  let out = text;
  for (const { kind, re } of SECRET_PATTERNS) {
    re.lastIndex = 0;
    out =
      kind === "generic-secret"
        ? out.replace(re, (_m, name: string) => `${name}=${REDACTED}`)
        : out.replace(re, REDACTED);
  }
  return out;
}
