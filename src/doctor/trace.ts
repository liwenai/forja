import { type Check, type Finding, proseLines } from "./types.js";

const TASK = /^\s*- \[( |x|X)\] (T-\d{2,})\b(.*)$/;
/** Task as a table row: `| [x] | T-04 Title | dep | RF-03 | … |`. */
const TASK_ROW = /^\s*\|\s*\[( |x|X)\]\s*\|\s*(T-\d{2,})\b(.*)$/;
const FT_ROW = /^\s*\|\s*\[(x|X)\]\s*\|\s*(FT-\d{2,})\s*\|/;

export const BASELINE_PATH = ".forja/baseline.json";

/** What was already closed at adoption: its evidence is judged as history (warning), not as an error. */
export interface Baseline {
  tasks: string[];
  featureTasks: string[];
  features: string[];
}

/** IDs cited in a text, with ranges `RF-01–05` or `RF-01–RF-05` expanded. */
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

/** Is an evidence line valid (§6.3)? Returns the reason if not. */
export function evidenceProblem(text: string): string | null {
  const m = DATE_SHA.exec(text);
  if (!m) return "missing «· YYYY-MM-DD · sha <commit>»";
  const date = new Date(`${m[1]}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== m[1])
    return `invalid date: ${m[1]}`;
  const exit = /→\s*exit\s+(-?\d+)/.exec(text);
  if (exit && exit[1] !== "0") return `the command ended with exit ${exit[1]}`;
  return null;
}

interface Task {
  id: string;
  done: boolean;
  line: number;
  title: string;
  /** Detail lines (sub-bullets) up to the next task or heading. */
  details: Array<{ line: number; text: string }>;
  /** Task written as a table row: the evidence is in the row itself. */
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

/** Baseline at adoption: tasks and features already closed or present. */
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

const HISTORIC = " (history from before Forja)";

function featIds(files: string[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const f of files) {
    const m = FEAT_DIR.exec(f);
    if (m) out.set(m[1] as string, `docs/specs/${m[1]}${m[2] ?? ""}`);
  }
  return out;
}

/** DOC-03: requirements without a task, references to missing IDs and duplicate IDs. */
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
          `${id} duplicated (first defined on line ${defined.get(id)?.line})`,
        );
      else {
        const priority = /\|\s*(P[0-3])\s*\|/.exec(text)?.[1];
        defined.set(id, {
          line,
          draft: /\[(QUESTION|PREGUNTA)\]/.test(text),
          ...(priority ? { priority } : {}),
        });
      }
    }
  }

  const tasksText = await ctx.read("TASKS.md");
  if (tasksText === null) return findings;
  const tasks = parseTasks(tasksText);
  const feats = featIds(ctx.files);
  // Requirements defined only in a feature spec (not yet registered in SPEC.md).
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
      add("TASKS.md", t.line, `${t.id} duplicated (first on line ${prev})`);
    else seen.set(t.id, t.line);
    for (const id of citedIds(t.title)) {
      cited.add(id);
      if (id.startsWith("FEAT-")) {
        if (!feats.has(id))
          add(
            "TASKS.md",
            t.line,
            `${t.id} cites ${id}, which does not exist in docs/specs/`,
          );
      } else if (spec !== null && !defined.has(id)) {
        const where = featDefs.get(id);
        if (where) {
          findings.push({
            check: "DOC-03",
            severity: "warning",
            file: "TASKS.md",
            line: t.line,
            message: `${t.id} cites ${id}, defined in ${where} but not registered in SPEC.md`,
          });
        } else
          add(
            "TASKS.md",
            t.line,
            `${t.id} cites ${id}, which is not defined in SPEC.md`,
          );
      }
    }
  }
  for (const [id, def] of defined) {
    if (!id.startsWith("RF-") || def.draft || cited.has(id)) continue;
    // P0 without a task is an error; P1–P3 can wait in the roadmap (warning).
    const p0 = def.priority === undefined || def.priority === "P0";
    findings.push({
      check: "DOC-03",
      severity: p0 ? "error" : "warning",
      file: "SPEC.md",
      line: def.line,
      message: `${id}${def.priority ? ` (${def.priority})` : ""} has no task in TASKS.md`,
    });
  }
  return findings;
};

/** DOC-04: closed tasks without valid evidence (root TASKS.md and each feature's FT table). */
export const checkEvidence: Check = async (ctx) => {
  const findings: Finding[] = [];
  const base = await loadBaseline(ctx.read);
  const sev = (historic: boolean) =>
    (historic ? "warning" : "error") as "warning" | "error";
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
            message: `${t.id} marked [x] without valid evidence (${why})${tail}`,
          });
        continue;
      }
      const evid = t.details.filter((d) =>
        /^\s*- (Evidence|Evidencia):/.test(d.text),
      );
      for (const e of evid) {
        const why = evidenceProblem(e.text);
        if (why)
          findings.push({
            check: "DOC-04",
            severity: sev(old),
            file: "TASKS.md",
            line: e.line,
            message: `${t.id}: invalid evidence (${why})${tail}`,
          });
      }
      if (t.done && !evid.some((e) => evidenceProblem(e.text) === null)) {
        findings.push({
          check: "DOC-04",
          severity: sev(old),
          file: "TASKS.md",
          line: t.line,
          message: `${t.id} marked [x] without valid evidence${tail}`,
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
          message: `${row[2]} marked [x] without valid evidence (${why})${old ? HISTORIC : ""}`,
        });
    }
  }
  return findings;
};

const VERDICTS = new Set([
  "AUTHORIZED",
  "REJECTED",
  "BLOCKED",
  "AUTORIZADO",
  "RECHAZADO",
  "BLOQUEADO",
]);
const cells = (l: string): string[] =>
  l
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => c.trim().replace(/^`|`$/g, ""));

/** DOC-06: release table rows without a valid verdict, without a session or with an incomplete SHA. */
export const checkReleases: Check = async (ctx) => {
  const findings: Finding[] = [];
  const text = await ctx.read("TASKS.md");
  if (text === null) return findings;
  const lines = proseLines(text);
  for (let i = 0; i < lines.length; i++) {
    const header = cells((lines[i] as { text: string }).text);
    const sha = header.findIndex((c) => /^sha$/i.test(c));
    const verdict = header.findIndex((c) => /^(verdict|veredicto)$/i.test(c));
    if (
      sha === -1 ||
      verdict === -1 ||
      !/^\s*\|/.test((lines[i] as { text: string }).text)
    )
      continue;
    const session = header.findIndex((c) => /session|sesi[oó]n/i.test(c));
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
          `release with incomplete SHA: «${row[sha] ?? ""}» (40 characters required)`,
        );
      const v = (row[verdict] ?? "").replace(/\*/g, "").toUpperCase();
      if (!VERDICTS.has(v))
        add(`release without a valid verdict: «${row[verdict] ?? ""}»`);
      if (session !== -1 && !(row[session] ?? "").trim())
        add("release without an auditor session");
    }
    i += 1;
  }
  return findings;
};

const FEAT_FILES = ["SPEC.md", "PLAN.md", "TASKS.md", "VERIFICATION.md"];

/** DOC-11: features missing one of their 4 files, or closed without a verdict in VERIFICATION.md. */
export const checkFeatures: Check = async (ctx) => {
  const findings: Finding[] = [];
  const base = await loadBaseline(ctx.read);
  for (const [id, dir] of featIds(ctx.files)) {
    const missing = FEAT_FILES.filter((f) => !ctx.fileSet.has(`${dir}/${f}`));
    if (missing.length)
      findings.push({
        check: "DOC-11",
        severity: base.features.includes(id) ? "warning" : "error",
        file: `${dir}/`,
        message: `${id}: missing ${missing.join(", ")}${base.features.includes(id) ? HISTORIC : ""}`,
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
    const section =
      /^##\s+(?:Verdict|Veredicto)\s*$([\s\S]*?)(?=^##\s|(?![\s\S]))/m.exec(
        verif.replace(/\r\n?/g, "\n"),
      );
    const ok = section?.[1]
      ?.split("\n")
      .some(
        (l) =>
          !l.trim().startsWith("<") &&
          /\b(approved|rejected|blocked|authorized|aprobado|rechazado|bloqueado|autorizado)\b/i.test(
            l,
          ),
      );
    if (!ok) {
      findings.push({
        check: "DOC-11",
        severity: base.features.includes(id) ? "warning" : "error",
        file: `${dir}/VERIFICATION.md`,
        message: `${id} has all its tasks closed but no verdict under «## Verdict»${base.features.includes(id) ? HISTORIC : ""}`,
      });
    }
  }
  return findings;
};
