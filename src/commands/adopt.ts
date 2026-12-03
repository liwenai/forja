import { execFile } from "node:child_process";
import { readdir, readFile, realpath, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { generateClaudeCode } from "../adapters/claude-code.js";
import { ExitCode } from "../core/exit-codes.js";
import { redact } from "../core/redact.js";
import { validateSchema } from "../core/schema.js";
import { sessionDir } from "../core/temp.js";
import { UnapprovedPlanError } from "../core/writer.js";
import { GIT_ENV, listFiles, readJson, readText } from "../diagnose/files.js";
import { detectGit } from "../diagnose/gitinfo.js";
import { type Diagnostico, diagnose } from "../diagnose/index.js";
import { BASELINE_PATH, computeBaseline } from "../doctor/trace.js";
import { ApplyError, applyPlan } from "../plan/apply.js";
import {
  type AdoptionPlan,
  buildPlan,
  planDiff,
  planMarkdown,
  planSummary,
} from "../plan/plan.js";
import {
  type Answers,
  answersToManifest,
  CONTEXT_PATH,
  stringifyContext,
} from "../wizard/answers.js";
import { runInterview } from "../wizard/interview.js";
import { CancelledError, type Prompter } from "../wizard/prompter.js";
import { installedTools } from "../wizard/tools.js";

const exec = promisify(execFile);

export interface AdoptOptions {
  root: string;
  /** null = decidir según el directorio (comando `forja` sin argumentos). */
  mode: "init" | "adopt" | null;
  answers?: string;
  approve?: string;
  runtime?: string;
  resume?: boolean;
  branch: string;
  allowDirty?: boolean;
  interactive: boolean;
  prompter: Prompter | null;
  out: (text: string) => void;
  err: (text: string) => void;
  today?: string;
  /** Para tests: herramientas opcionales "instaladas". Por defecto, las del PATH. */
  installedTools?: string[];
}

class UsageError extends Error {}

const REQUIRED_ANSWERS = [
  "answersVersion (1)",
  "runtime (claude-code)",
  "mode (init | adopt)",
  "domain",
];

async function isEmptyProject(root: string): Promise<boolean> {
  const entries = (await readdir(root)).filter((e) => e !== ".git");
  return entries.length === 0;
}

async function loadAnswersFile(file: string): Promise<Answers> {
  let data: unknown;
  try {
    data = JSON.parse(await readFile(file, "utf8"));
  } catch (e) {
    throw new UsageError(
      `no se pudo leer ${file}: ${e instanceof Error ? e.message : String(e)}`,
    );
  }
  const v = validateSchema<Answers>("answers", data);
  if (!v.ok)
    throw new UsageError(
      `${file} inválido: ${v.issues.map((i) => `${i.path} ${i.message}`).join("; ")}`,
    );
  return v.value;
}

async function headSha(root: string): Promise<string | undefined> {
  try {
    const { stdout } = await exec(
      "git",
      ["-C", root, "rev-parse", "--short", "HEAD"],
      { env: GIT_ENV },
    );
    return stdout.trim() || undefined;
  } catch {
    return undefined;
  }
}

async function makePlan(
  root: string,
  answers: Answers,
  diag: Diagnostico | null,
  today: string,
) {
  if (answers.runtime !== "claude-code") {
    throw new UsageError(
      "OpenCode llega en la siguiente versión (MVP-2); por ahora solo claude-code",
    );
  }
  const { manifest, extras } = answersToManifest(answers, diag, root, today);
  if (diag && extras.diagnostico) {
    const sha = await headSha(root);
    if (sha) extras.diagnostico.sha = sha;
  }
  const generated = await generateClaudeCode(manifest, extras);
  const state = [
    // Datos del asistente que no viven en forja.json; doctor los usa para regenerar (DOC-08).
    { path: CONTEXT_PATH, content: stringifyContext(extras) },
    ...(diag
      ? [
          {
            path: ".forja/diagnostico.json",
            content: `${JSON.stringify(diag, null, 2)}\n`,
          },
        ]
      : []),
    // La línea base se fija en la primera adopción y no se recalcula: lo cerrado después se exige completo.
    ...(diag && (await readText(root, BASELINE_PATH)) === null
      ? [
          {
            path: BASELINE_PATH,
            content: `${JSON.stringify(await computeBaseline((p) => readText(root, p), await listFiles(root, diag.git.isRepo)), null, 2)}\n`,
          },
        ]
      : []),
  ];
  return buildPlan(root, generated, state);
}

/** Nombre del proyecto: `package.json` (sin scope) o, si no hay, el nombre del directorio. */
async function defaultProjectName(
  root: string,
  files: string[],
): Promise<string> {
  const pkg = files.includes("package.json")
    ? await readJson<{ name?: string }>(root, "package.json")
    : null;
  return pkg?.name?.replace(/^@[^/]+\//, "") || path.basename(root);
}

/**
 * `forja`, `forja init` y `forja adopt` (SPEC §7.0–7.2). Nada se escribe en el repo antes de la
 * aprobación; diagnóstico, respuestas y plan viven en un temporal fuera del repo.
 */
export async function runAdopt(o: AdoptOptions): Promise<number> {
  const today = o.today ?? new Date().toISOString().slice(0, 10);
  const p = o.prompter;
  try {
    const root = await realpath(o.root).catch(() => {
      throw new UsageError(`no existe el directorio ${o.root}`);
    });
    const empty = await isEmptyProject(root);
    if (
      o.runtime &&
      !["claude-code", "opencode", "codex"].includes(o.runtime)
    ) {
      throw new UsageError(
        `runtime desconocido: ${o.runtime} (claude-code | opencode | codex)`,
      );
    }

    // Q-00 · runtime: siempre la primera pregunta.
    let runtime = o.runtime as Answers["runtime"] | undefined;
    if (!runtime && o.interactive && p && !o.answers) {
      runtime = await p.select<Answers["runtime"]>({
        id: "Q-00",
        message: "¿Para qué agente es este setup?",
        options: [
          { value: "claude-code", label: "Claude Code" },
          {
            value: "opencode",
            label: "OpenCode",
            hint: "próximamente",
            disabled: true,
          },
          {
            value: "codex",
            label: "Codex",
            hint: "próximamente",
            disabled: true,
          },
        ],
        initial: "claude-code",
      });
    }

    if (runtime === "opencode" || runtime === "codex") {
      throw new UsageError(
        `${runtime === "opencode" ? "OpenCode llega en la siguiente versión (MVP-2)" : "Codex llega en una versión posterior"}; por ahora solo claude-code`,
      );
    }

    // Q-01 · init o adopt.
    let mode = o.mode;
    if (!mode) {
      if (!o.interactive || !p) mode = empty ? "init" : "adopt";
      else {
        mode = await p.select<"init" | "adopt">({
          id: "Q-01",
          message: empty
            ? "Directorio vacío: ¿creo un proyecto nuevo?"
            : "Hay código: ¿adopto el marco en este proyecto?",
          options: [
            {
              value: empty ? "init" : "adopt",
              label: empty
                ? "Sí, proyecto nuevo (init)"
                : "Sí, adoptar (adopt)",
            },
            {
              value: empty ? "adopt" : "init",
              label: empty
                ? "No, adoptar igualmente"
                : "No, tratarlo como nuevo",
            },
          ],
          initial: empty ? "init" : "adopt",
        });
      }
    }
    if (mode === "init" && !empty)
      throw new UsageError(
        "forja init necesita un directorio vacío; usa forja adopt",
      );

    if (p && o.interactive)
      p.intro(
        mode === "init"
          ? "Forja · proyecto nuevo"
          : "Forja · adoptar proyecto existente",
      );

    const diag = mode === "adopt" ? await diagnose(root) : null;
    const git = diag?.git ?? (await detectGit(root));
    const files = await listFiles(root, git.isRepo);
    const session = await sessionDir(root);
    const answersPath = path.join(session, "answers.json");

    // Respuestas: archivo, o entrevista interactiva.
    let answers: Answers;
    if (o.answers) {
      answers = await loadAnswersFile(o.answers);
      if (o.runtime) answers.runtime = o.runtime as Answers["runtime"];
      answers.mode = mode;
      answers.projectName ??= await defaultProjectName(root, files);
    } else if (!o.interactive || !p) {
      throw new UsageError(
        `sin terminal interactiva: usa --answers <archivo>. Campos obligatorios: ${REQUIRED_ANSWERS.join(", ")}`,
      );
    } else {
      const previous = o.resume
        ? ((await readJson<Answers>(session, "answers.json")) ?? undefined)
        : undefined;
      const readmeFile = files.find((f) => /^readme(\.md)?$/i.test(f));
      answers = await runInterview(p, {
        mode,
        diag,
        files,
        projectName: await defaultProjectName(root, files),
        readme: readmeFile ? await readText(root, readmeFile) : null,
        ...(previous ? { previous } : {}),
        ...(runtime ? { runtime } : {}),
        installedTools: o.installedTools ?? installedTools(),
      });
    }
    await writeFile(answersPath, `${JSON.stringify(answers, null, 2)}\n`, {
      mode: 0o600,
    });
    if (answers.dirtyTree === "cancel") throw new CancelledError();

    // Plan.
    let plan: AdoptionPlan = await makePlan(root, answers, diag, today);
    const savePlan = async (pl: AdoptionPlan) => {
      await writeFile(
        path.join(session, "forja-plan.md"),
        planMarkdown(pl, path.basename(root)),
      );
      await writeFile(path.join(session, "forja-plan.diff"), planDiff(pl));
    };
    await savePlan(plan);

    const branch = mode === "adopt" ? o.branch : null;
    const allowDirty = o.allowDirty || answers.dirtyTree === "allow-untouched";

    if (!o.interactive || !p) {
      if (!o.approve) {
        o.out(redact(planMarkdown(plan, path.basename(root))));
        o.out(
          `Plan y diff en ${session}\nPara escribir: repite el comando con --approve ${plan.hash}\n`,
        );
        return ExitCode.Ok;
      }
      if (o.approve !== plan.hash)
        throw new UnapprovedPlanError(
          "el plan cambió desde que lo revisaste; revísalo de nuevo",
        );
    } else {
      // Bucle de aprobación.
      for (;;) {
        const s = planSummary(plan);
        const conflicts = plan.conflicts.length
          ? `\n${plan.conflicts.map((c) => `⚠ ${c.path}: ${c.message}`).join("\n")}`
          : "";
        p.note(
          `${s.create} crear · ${s.merge} fusionar · ${s.respect} respetar${conflicts}\nPlan completo: ${path.join(session, "forja-plan.md")}`,
          "Plan",
        );
        const choice = await p.select({
          id: "approve",
          message: "¿Qué hacemos?",
          options: [
            { value: "diff", label: "Ver diff" },
            { value: "edit", label: "Editar respuestas" },
            {
              value: "apply",
              label: branch
                ? `Aprobar y escribir en la rama ${branch}`
                : "Aprobar y escribir",
            },
            { value: "cancel", label: "Cancelar" },
          ],
          initial: "diff",
        });
        if (choice === "cancel") throw new CancelledError();
        if (choice === "apply") break;
        if (choice === "diff") {
          o.out(redact(planDiff(plan)));
          continue;
        }
        answers = await runInterview(p, {
          mode,
          diag,
          files,
          projectName: answers.projectName ?? path.basename(root),
          readme: null,
          previous: answers,
          runtime: answers.runtime,
        });
        await writeFile(answersPath, `${JSON.stringify(answers, null, 2)}\n`, {
          mode: 0o600,
        });
        plan = await makePlan(root, answers, diag, today);
        await savePlan(plan);
      }
    }

    // Escritura.
    if (mode === "init" && !git.isRepo)
      await exec("git", ["-C", root, "init", "-q", "-b", "main"], {
        env: GIT_ENV,
      });
    const result = await applyPlan(root, plan, {
      approvedHash: plan.hash,
      branch,
      allowDirty,
    });

    const done = [
      `Escritos ${result.written.length} archivo(s)${result.branch ? ` en la rama ${result.branch}` : ""}. Sin commit.`,
      "Revisa con `git status` y `git diff`; el commit lo haces tú.",
      "Después abre Claude Code en este directorio y acepta la confianza de la carpeta: sin ella Claude Code ignora los permisos allow y los servidores MCP pre-aprobados (el guard y los deny sí se aplican).",
      "Luego escribe tu primer requerimiento, con o sin /spec.",
    ].join("\n");
    if (p && o.interactive) p.outro(done);
    else o.out(`${done}\n`);
    return ExitCode.Ok;
  } catch (e) {
    if (e instanceof CancelledError) {
      if (p && o.interactive) p.outro(e.message);
      else o.err(`forja: ${e.message}\n`);
      return ExitCode.Usage;
    }
    if (
      e instanceof UsageError ||
      e instanceof ApplyError ||
      e instanceof UnapprovedPlanError
    ) {
      o.err(`forja: ${e.message}\n`);
      return ExitCode.Usage;
    }
    throw e;
  }
}
