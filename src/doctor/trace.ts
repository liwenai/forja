import { type Check, type Finding, proseLines } from "./types.js";

const TASK = /^\s*- \[( |x|X)\] (T-\d{2,})\b(.*)$/;
const REQ_DEF =
  /^\s*(?:\|\s*|[-*]\s+(?:\*\*)?|#{1,6}\s+)(RNF-\d{2,}|RF-\d{2,})\b/;
const FEAT_DIR = /^docs\/specs\/(FEAT-\d{4})(-[^/]+)?\/([^/]+)$/;
const DATE_SHA = /· (\d{4}-\d{2}-\d{2}) · sha ([0-9a-f]{7,40})\b/;

/** ¿Es válida una evidencia (§6.3)? Devuelve el motivo si no. */
export function evidenceProblem(text: string): string | null {
  const m = DATE_SHA.exec(text);
  if (!m) return "falta «· AAAA-MM-DD · sha <commit>»";
  const date = new Date(`${m[1]}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== m[1])
    return `fecha inválida: ${m[1]}`;
  const exit = /→\s*exit\s+(-?\d+)/.exec(text);
  if (exit && exit[1] !== "0") return `el comando terminó con exit ${exit[1]}`;
  return null;
}

interface Task {
  id: string;
  done: boolean;
  line: number;
  title: string;
  /** Líneas de detalle (sub-viñetas) hasta la siguiente tarea o encabezado. */
  details: Array<{ line: number; text: string }>;
}

export function parseTasks(text: string): Task[] {
  const tasks: Task[] = [];
  let current: Task | null = null;
  for (const { line, text: l } of proseLines(text)) {
    const m = TASK.exec(l);
    if (m) {
      current = {
        id: m[2] as string,
        done: m[1] !== " ",
        line,
        title: m[3] ?? "",
        details: [],
      };
      tasks.push(current);
    } else if (/^#{1,6}\s/.test(l) || /^- /.test(l)) {
      current = null;
    } else if (current && /^\s+\S/.test(l)) {
      current.details.push({ line, text: l });
    }
  }
  return tasks;
}

function featIds(files: string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const f of files) {
    const m = FEAT_DIR.exec(f);
    if (m) out.set(m[1] as string, `docs/specs/${m[1]}${m[2] ?? ""}`);
  }
  return out;
}

/** DOC-03: requisitos sin tarea, referencias a IDs inexistentes e IDs duplicados. */
export const checkIds: Check = async (ctx) => {
  const findings: Finding[] = [];
  const add = (file: string, line: number, message: string) =>
    findings.push({ check: "DOC-03", severity: "error", file, line, message });

  const spec = await ctx.read("SPEC.md");
  const defined = new Map<
    string,
    { line: number; draft: boolean; priority?: string }
  >();
  if (spec !== null) {
    for (const { line, text } of proseLines(spec)) {
      const m = REQ_DEF.exec(text);
      if (!m) continue;
      const id = m[1] as string;
      if (defined.has(id))
        add(
          "SPEC.md",
          line,
          `${id} duplicado (primera definición en la línea ${defined.get(id)?.line})`,
        );
      else {
        const priority = /\|\s*(P[0-3])\s*\|/.exec(text)?.[1];
        defined.set(id, {
          line,
          draft: /\[PREGUNTA\]/.test(text),
          ...(priority ? { priority } : {}),
        });
      }
    }
  }

  const tasksText = await ctx.read("TASKS.md");
  if (tasksText === null) return findings;
  const tasks = parseTasks(tasksText);
  const feats = featIds(ctx.files);
  const seen = new Map<string, number>();
  const cited = new Set<string>();
  for (const t of tasks) {
    const prev = seen.get(t.id);
    if (prev !== undefined)
      add(
        "TASKS.md",
        t.line,
        `${t.id} duplicada (primera en la línea ${prev})`,
      );
    else seen.set(t.id, t.line);
    for (const m of t.title.matchAll(
      /\b(RNF-\d{2,}|RF-\d{2,}|FEAT-\d{4})\b/g,
    )) {
      const id = m[1] as string;
      cited.add(id);
      if (id.startsWith("FEAT-")) {
        if (!feats.has(id))
          add(
            "TASKS.md",
            t.line,
            `${t.id} cita ${id}, que no existe en docs/specs/`,
          );
      } else if (spec !== null && !defined.has(id)) {
        add(
          "TASKS.md",
          t.line,
          `${t.id} cita ${id}, que no está definido en SPEC.md`,
        );
      }
    }
  }
  for (const [id, def] of defined) {
    if (!id.startsWith("RF-") || def.draft || cited.has(id)) continue;
    // P0 sin tarea es un error; P1–P3 pueden esperar en el roadmap (aviso).
    const p0 = def.priority === undefined || def.priority === "P0";
    findings.push({
      check: "DOC-03",
      severity: p0 ? "error" : "aviso",
      file: "SPEC.md",
      line: def.line,
      message: `${id}${def.priority ? ` (${def.priority})` : ""} no tiene ninguna tarea en TASKS.md`,
    });
  }
  return findings;
};

/** DOC-04: tareas cerradas sin evidencia válida (TASKS.md global y tablas FT de cada feature). */
export const checkEvidence: Check = async (ctx) => {
  const findings: Finding[] = [];
  const tasksText = await ctx.read("TASKS.md");
  if (tasksText !== null) {
    for (const t of parseTasks(tasksText)) {
      const evid = t.details.filter((d) => /^\s*- Evidencia:/.test(d.text));
      for (const e of evid) {
        const why = evidenceProblem(e.text);
        if (why)
          findings.push({
            check: "DOC-04",
            severity: "error",
            file: "TASKS.md",
            line: e.line,
            message: `${t.id}: evidencia inválida (${why})`,
          });
      }
      if (t.done && !evid.some((e) => evidenceProblem(e.text) === null)) {
        findings.push({
          check: "DOC-04",
          severity: "error",
          file: "TASKS.md",
          line: t.line,
          message: `${t.id} marcada [x] sin evidencia válida`,
        });
      }
    }
  }
  for (const f of ctx.files) {
    const m = FEAT_DIR.exec(f);
    if (m?.[3] !== "TASKS.md") continue;
    const text = await ctx.read(f);
    if (text === null) continue;
    for (const { line, text: l } of proseLines(text)) {
      const row = /^\s*\|\s*\[(x|X)\]\s*\|\s*(FT-\d{2,})\s*\|/.exec(l);
      if (!row) continue;
      const why = evidenceProblem(l);
      if (why)
        findings.push({
          check: "DOC-04",
          severity: "error",
          file: f,
          line,
          message: `${row[2]} marcada [x] sin evidencia válida (${why})`,
        });
    }
  }
  return findings;
};

const VERDICTS = new Set(["AUTORIZADO", "RECHAZADO", "BLOQUEADO"]);
const cells = (l: string): string[] =>
  l
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => c.trim().replace(/^`|`$/g, ""));

/** DOC-06: filas de la tabla de releases sin veredicto válido, sin sesión o con SHA incompleto. */
export const checkReleases: Check = async (ctx) => {
  const findings: Finding[] = [];
  const text = await ctx.read("TASKS.md");
  if (text === null) return findings;
  const lines = proseLines(text);
  for (let i = 0; i < lines.length; i++) {
    const header = cells((lines[i] as { text: string }).text);
    const sha = header.findIndex((c) => /^sha$/i.test(c));
    const verdict = header.findIndex((c) => /^veredicto$/i.test(c));
    if (
      sha === -1 ||
      verdict === -1 ||
      !/^\s*\|/.test((lines[i] as { text: string }).text)
    )
      continue;
    const session = header.findIndex((c) => /sesi[oó]n/i.test(c));
    for (
      let j = i + 2;
      j < lines.length && /^\s*\|/.test((lines[j] as { text: string }).text);
      j++
    ) {
      const { line, text: l } = lines[j] as { line: number; text: string };
      const row = cells(l);
      if (row.every((c) => c === "")) continue;
      const add = (message: string) =>
        findings.push({
          check: "DOC-06",
          severity: "error",
          file: "TASKS.md",
          line,
          message,
        });
      if (!/^[0-9a-f]{40}$/.test(row[sha] ?? ""))
        add(
          `release con SHA incompleto: «${row[sha] ?? ""}» (se exigen 40 caracteres)`,
        );
      const v = (row[verdict] ?? "").replace(/\*/g, "").toUpperCase();
      if (!VERDICTS.has(v))
        add(`release sin veredicto válido: «${row[verdict] ?? ""}»`);
      if (session !== -1 && !(row[session] ?? "").trim())
        add("release sin sesión del auditor");
    }
    i += 1;
  }
  return findings;
};

const FEAT_FILES = ["SPEC.md", "PLAN.md", "TASKS.md", "VERIFICATION.md"];

/** DOC-11: features sin alguno de sus 4 archivos, o cerradas sin veredicto en VERIFICATION.md. */
export const checkFeatures: Check = async (ctx) => {
  const findings: Finding[] = [];
  for (const [id, dir] of featIds(ctx.files)) {
    const missing = FEAT_FILES.filter((f) => !ctx.fileSet.has(`${dir}/${f}`));
    if (missing.length)
      findings.push({
        check: "DOC-11",
        severity: "error",
        file: `${dir}/`,
        message: `${id}: faltan ${missing.join(", ")}`,
      });
    const tasks = await ctx.read(`${dir}/TASKS.md`);
    if (tasks === null) continue;
    const rows = proseLines(tasks)
      .map((l) => /^\s*\|\s*\[( |x|X)\]\s*\|\s*FT-\d{2,}/.exec(l.text))
      .filter((m): m is RegExpExecArray => m !== null);
    const closed = rows.length > 0 && rows.every((m) => m[1] !== " ");
    if (!closed) continue;
    const verif = await ctx.read(`${dir}/VERIFICATION.md`);
    if (verif === null) continue;
    const section = /^##\s+Veredicto\s*$([\s\S]*?)(?=^##\s|(?![\s\S]))/m.exec(
      verif.replace(/\r\n?/g, "\n"),
    );
    const ok = section?.[1]
      ?.split("\n")
      .some(
        (l) =>
          !l.trim().startsWith("<") &&
          /\b(aprobado|rechazado|bloqueado|autorizado)\b/i.test(l),
      );
    if (!ok) {
      findings.push({
        check: "DOC-11",
        severity: "error",
        file: `${dir}/VERIFICATION.md`,
        message: `${id} tiene todas sus tareas cerradas pero no hay veredicto en «## Veredicto»`,
      });
    }
  }
  return findings;
};
