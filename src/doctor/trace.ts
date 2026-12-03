import { type Check, type Finding, proseLines } from "./types.js";

const TASK = /^\s*- \[( |x|X)\] (T-\d{2,})\b(.*)$/;
/** Tarea en tabla: `| [x] | T-04 Título | dep | RF-03 | … |`. */
const TASK_ROW = /^\s*\|\s*\[( |x|X)\]\s*\|\s*(T-\d{2,})\b(.*)$/;
const FT_ROW = /^\s*\|\s*\[(x|X)\]\s*\|\s*(FT-\d{2,})\s*\|/;

export const BASELINE_PATH = ".forja/baseline.json";

/** Lo que ya estaba cerrado al adoptar: su evidencia se juzga como histórico (aviso), no como error. */
export interface Baseline {
  tasks: string[];
  featureTasks: string[];
  features: string[];
}

/** IDs citados en un texto, con rangos `RF-01–05` o `RF-01–RF-05` expandidos. */
export function citedIds(text: string): string[] {
  const out = new Set<string>();
  for (const m of text.matchAll(
    /\b(RNF|RF)-(\d{2,})\s*[–—-]\s*(?:(?:RNF|RF)-)?(\d{2,})\b/g,
  )) {
    const [from, to] = [Number(m[2]), Number(m[3])];
    if (to >= from && to - from <= 50) {
      for (let i = from; i <= to; i++)
        out.add(`${m[1]}-${String(i).padStart((m[2] as string).length, "0")}`);
    }
  }
  for (const m of text.matchAll(/\b(RNF-\d{2,}|RF-\d{2,}|FEAT-\d{4})\b/g))
    out.add(m[1] as string);
  return [...out];
}
const REQ_DEF =
  /^\s*(?:\|\s*|[-*]\s+|#{1,6}\s+)(?:\*\*)?(RNF-\d{2,}|RF-\d{2,})\b/;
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
  /** Tarea escrita como fila de tabla: la evidencia va en la propia fila. */
  row: boolean;
}

export function parseTasks(text: string): Task[] {
  const tasks: Task[] = [];
  let current: Task | null = null;
  for (const { line, text: l } of proseLines(text)) {
    const m = TASK.exec(l);
    const row = m ? null : TASK_ROW.exec(l);
    if (m) {
      current = {
        id: m[2] as string,
        done: m[1] !== " ",
        line,
        title: m[3] ?? "",
        details: [],
        row: false,
      };
      tasks.push(current);
    } else if (row) {
      tasks.push({
        id: row[2] as string,
        done: row[1] !== " ",
        line,
        title: row[3] ?? "",
        details: [],
        row: true,
      });
      current = null;
    } else if (/^#{1,6}\s/.test(l) || /^- /.test(l)) {
      current = null;
    } else if (current && /^\s+\S/.test(l)) {
      current.details.push({ line, text: l });
    }
  }
  return tasks;
}

/** Línea base al adoptar: tareas y features ya cerradas o existentes. */
export async function computeBaseline(
  read: (p: string) => Promise<string | null>,
  files: string[],
): Promise<Baseline> {
  const tasksText = await read("TASKS.md");
  const tasks = tasksText
    ? parseTasks(tasksText)
        .filter((t) => t.done)
        .map((t) => t.id)
    : [];
  const featureTasks: string[] = [];
  const features = [...featIds(files).keys()].sort();
  for (const [id, dir] of featIds(files)) {
    const text = await read(`${dir}/TASKS.md`);
    if (!text) continue;
    for (const { text: l } of proseLines(text)) {
      const r = FT_ROW.exec(l);
      if (r) featureTasks.push(`${id}/${r[2]}`);
    }
  }
  return {
    tasks: [...new Set(tasks)].sort(),
    featureTasks: featureTasks.sort(),
    features,
  };
}

async function loadBaseline(
  read: (p: string) => Promise<string | null>,
): Promise<Baseline> {
  try {
    const b = JSON.parse(
      (await read(BASELINE_PATH)) ?? "{}",
    ) as Partial<Baseline>;
    return {
      tasks: b.tasks ?? [],
      featureTasks: b.featureTasks ?? [],
      features: b.features ?? [],
    };
  } catch {
    return { tasks: [], featureTasks: [], features: [] };
  }
}

const HISTORIC = " (histórico anterior a Forja)";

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
  // Requisitos definidos solo en la spec de una feature (aún sin registrar en SPEC.md).
  const featDefs = new Map<string, string>();
  for (const [fid, dir] of feats) {
    const text = await ctx.read(`${dir}/SPEC.md`);
    if (!text) continue;
    for (const { text: l } of proseLines(text)) {
      const m = REQ_DEF.exec(l);
      if (m && !featDefs.has(m[1] as string)) featDefs.set(m[1] as string, fid);
    }
  }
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
    for (const id of citedIds(t.title)) {
      cited.add(id);
      if (id.startsWith("FEAT-")) {
        if (!feats.has(id))
          add(
            "TASKS.md",
            t.line,
            `${t.id} cita ${id}, que no existe en docs/specs/`,
          );
      } else if (spec !== null && !defined.has(id)) {
        const where = featDefs.get(id);
        if (where) {
          findings.push({
            check: "DOC-03",
            severity: "aviso",
            file: "TASKS.md",
            line: t.line,
            message: `${t.id} cita ${id}, definido en ${where} pero no registrado en SPEC.md`,
          });
        } else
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
  const base = await loadBaseline(ctx.read);
  const sev = (historic: boolean) =>
    (historic ? "aviso" : "error") as "aviso" | "error";
  const tasksText = await ctx.read("TASKS.md");
  if (tasksText !== null) {
    for (const t of parseTasks(tasksText)) {
      const old = base.tasks.includes(t.id);
      const tail = old ? HISTORIC : "";
      if (t.row) {
        const why = t.done ? evidenceProblem(t.title) : null;
        if (why)
          findings.push({
            check: "DOC-04",
            severity: sev(old),
            file: "TASKS.md",
            line: t.line,
            message: `${t.id} marcada [x] sin evidencia válida (${why})${tail}`,
          });
        continue;
      }
      const evid = t.details.filter((d) => /^\s*- Evidencia:/.test(d.text));
      for (const e of evid) {
        const why = evidenceProblem(e.text);
        if (why)
          findings.push({
            check: "DOC-04",
            severity: sev(old),
            file: "TASKS.md",
            line: e.line,
            message: `${t.id}: evidencia inválida (${why})${tail}`,
          });
      }
      if (t.done && !evid.some((e) => evidenceProblem(e.text) === null)) {
        findings.push({
          check: "DOC-04",
          severity: sev(old),
          file: "TASKS.md",
          line: t.line,
          message: `${t.id} marcada [x] sin evidencia válida${tail}`,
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
      const row = FT_ROW.exec(l);
      if (!row) continue;
      const old = base.featureTasks.includes(`${m[1]}/${row[2]}`);
      const why = evidenceProblem(l);
      if (why)
        findings.push({
          check: "DOC-04",
          severity: sev(old),
          file: f,
          line,
          message: `${row[2]} marcada [x] sin evidencia válida (${why})${old ? HISTORIC : ""}`,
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
  const base = await loadBaseline(ctx.read);
  for (const [id, dir] of featIds(ctx.files)) {
    const missing = FEAT_FILES.filter((f) => !ctx.fileSet.has(`${dir}/${f}`));
    if (missing.length)
      findings.push({
        check: "DOC-11",
        severity: base.features.includes(id) ? "aviso" : "error",
        file: `${dir}/`,
        message: `${id}: faltan ${missing.join(", ")}${base.features.includes(id) ? HISTORIC : ""}`,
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
        severity: base.features.includes(id) ? "aviso" : "error",
        file: `${dir}/VERIFICATION.md`,
        message: `${id} tiene todas sus tareas cerradas pero no hay veredicto en «## Veredicto»${base.features.includes(id) ? HISTORIC : ""}`,
      });
    }
  }
  return findings;
};
