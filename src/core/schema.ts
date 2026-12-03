import { readFileSync } from "node:fs";
import { Ajv, type ErrorObject, type ValidateFunction } from "ajv";

export type SchemaName = "forja" | "answers" | "diagnostico";

export interface SchemaIssue {
  /** Ruta JSON Pointer del campo, p. ej. `/roles/0/permissions/write`. Raíz = `/`. */
  path: string;
  message: string;
}

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; issues: SchemaIssue[] };

const ajv = new Ajv({ allErrors: true, strict: true });
const cache = new Map<SchemaName, ValidateFunction>();

function compiled(name: SchemaName): ValidateFunction {
  let fn = cache.get(name);
  if (!fn) {
    const url = new URL(`../../schema/${name}.schema.json`, import.meta.url);
    fn = ajv.compile(JSON.parse(readFileSync(url, "utf8")));
    cache.set(name, fn);
  }
  return fn;
}

function toIssue(e: ErrorObject): SchemaIssue {
  let path = e.instancePath || "/";
  let message = e.message ?? "valor inválido";
  if (e.keyword === "additionalProperties") {
    const extra = (e.params as { additionalProperty: string })
      .additionalProperty;
    path = `${e.instancePath}/${extra}`;
    message = "campo no permitido";
  } else if (e.keyword === "required") {
    const missing = (e.params as { missingProperty: string }).missingProperty;
    path = `${e.instancePath}/${missing}`;
    message = "campo obligatorio";
  } else if (e.keyword === "enum" || e.keyword === "const") {
    const allowed = e.params as {
      allowedValues?: unknown[];
      allowedValue?: unknown;
    };
    const values = allowed.allowedValues ?? [allowed.allowedValue];
    message = `debe ser uno de: ${values.map((v) => JSON.stringify(v)).join(", ")}`;
  }
  return { path, message };
}

/** Valida datos contra uno de los esquemas publicados en `schema/`. */
export function validateSchema<T>(
  name: SchemaName,
  data: unknown,
): ValidationResult<T> {
  const fn = compiled(name);
  if (fn(data)) return { ok: true, value: data as T };
  const seen = new Set<string>();
  const issues: SchemaIssue[] = [];
  for (const e of fn.errors ?? []) {
    const issue = toIssue(e);
    const key = `${issue.path}|${issue.message}`;
    if (!seen.has(key)) {
      seen.add(key);
      issues.push(issue);
    }
  }
  return { ok: false, issues };
}
