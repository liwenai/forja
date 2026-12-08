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
import { type Diagnosis, diagnose } from "../diagnose/index.js";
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
  /** null = decide from the directory (`forja` with no arguments). */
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
  /** For tests: "installed" optional tools. Defaults to the ones on PATH. */
  installedTools?: string[];
}

class UsageError extends Error {}

const REQUIRED_ANSWERS = [
  "answersVersion (1)",
  "runtime (claude-code)",
  "mode (init | adopt)",
  "domain",
];

/**
 * Files a fresh repository is created with (`git init`, a GitHub template): a project with only these
 * still counts as new. Forja never writes any of them, so `init` leaves them as they are.
 */
const SCAFFOLD_FILE =
  /^(readme|license|licence|copying)(\.(md|txt|rst))?$|^\.git(ignore|attributes)$/i;

async function isEmptyProject(root: string): Promise<boolean> {
  return (await readdir(root)).every(
    (e) => e === ".git" || SCAFFOLD_FILE.test(e),
  );
}

async function loadAnswersFile(file: string): Promise<Answers> {
  let data: unknown;
  try {
    data = JSON.parse(await readFile(file, "utf8"));
  } catch (e) {
    throw new UsageError(
      `could not read ${file}: ${e instanceof Error ? e.message : String(e)}`,
    );
  }
  const v = validateSchema<Answers>("answers", data);
  if (!v.ok)
    throw new UsageError(
      `invalid ${file}: ${v.issues.map((i) => `${i.path} ${i.message}`).join("; ")}`,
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
  diag: Diagnosis | null,
  today: string,
) {
  if (answers.runtime !== "claude-code") {
    throw new UsageError(
      "OpenCode arrives in the next release (MVP-2); only claude-code for now",
    );
  }
  const { manifest, extras } = answersToManifest(answers, diag, root, today);
  if (diag && extras.diagnosis) {
    const sha = await headSha(root);
    if (sha) extras.diagnosis.sha = sha;
  }
  const generated = await generateClaudeCode(manifest, extras);
  const state = [
    // Wizard data that does not live in forja.json; doctor uses it to regenerate (DOC-08).
    { path: CONTEXT_PATH, content: stringifyContext(extras) },
    ...(diag
      ? [
          {
            path: ".forja/diagnosis.json",
            content: `${JSON.stringify(diag, null, 2)}\n`,
          },
        ]
      : []),
    // The baseline is set at the first adoption and never recomputed: anything closed later must be complete.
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

/** Project name: `package.json` (without scope) or, if absent, the directory name. */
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
 * `forja`, `forja init` and `forja adopt` (SPEC §7.0–7.2). Nothing is written to the repo before
 * approval; the diagnosis, answers and plan live in a temporary folder outside the repo.
 */
export async function runAdopt(o: AdoptOptions): Promise<number> {
  const today = o.today ?? new Date().toISOString().slice(0, 10);
  const p = o.prompter;
  try {
    const root = await realpath(o.root).catch(() => {
      throw new UsageError(`directory ${o.root} does not exist`);
    });
    const empty = await isEmptyProject(root);
    if (
      o.runtime &&
      !["claude-code", "opencode", "codex"].includes(o.runtime)
    ) {
      throw new UsageError(
        `unknown runtime: ${o.runtime} (claude-code | opencode | codex)`,
      );
    }

    // Q-00 · runtime: always the first question.
    let runtime = o.runtime as Answers["runtime"] | undefined;
    if (!runtime && o.interactive && p && !o.answers) {
      runtime = await p.select<Answers["runtime"]>({
        id: "Q-00",
        message: "Which agent is this setup for?",
        options: [
          { value: "claude-code", label: "Claude Code" },
          {
            value: "opencode",
            label: "OpenCode",
            hint: "coming soon",
            disabled: true,
          },
          {
            value: "codex",
            label: "Codex",
            hint: "coming soon",
            disabled: true,
          },
        ],
        initial: "claude-code",
      });
    }

    if (runtime === "opencode" || runtime === "codex") {
      throw new UsageError(
        `${runtime === "opencode" ? "OpenCode arrives in the next release (MVP-2)" : "Codex arrives in a later release"}; only claude-code for now`,
      );
    }

    // Q-01 · init or adopt.
    let mode = o.mode;
    if (!mode) {
      if (!o.interactive || !p) mode = empty ? "init" : "adopt";
      else {
        mode = await p.select<"init" | "adopt">({
          id: "Q-01",
          message: empty
            ? "Empty directory: create a new project?"
            : "Code found: adopt the framework in this project?",
          options: [
            {
              value: empty ? "init" : "adopt",
              label: empty ? "Yes, new project (init)" : "Yes, adopt (adopt)",
            },
            {
              value: empty ? "adopt" : "init",
              label: empty ? "No, adopt anyway" : "No, treat it as new",
            },
          ],
          initial: empty ? "init" : "adopt",
        });
      }
    }
    if (mode === "init" && !empty)
      throw new UsageError(
        "forja init needs an empty directory (only .git, README, LICENSE, .gitignore, .gitattributes); use forja adopt",
      );

    if (p && o.interactive)
      p.intro(
        mode === "init"
          ? "Forja · new project"
          : "Forja · adopt existing project",
      );

    const diag = mode === "adopt" ? await diagnose(root) : null;
    const git = diag?.git ?? (await detectGit(root));
    const files = await listFiles(root, git.isRepo);
    const session = await sessionDir(root);
    const answersPath = path.join(session, "answers.json");

    // Answers: file, or interactive interview.
    let answers: Answers;
    if (o.answers) {
      answers = await loadAnswersFile(o.answers);
      if (o.runtime) answers.runtime = o.runtime as Answers["runtime"];
      answers.mode = mode;
      answers.projectName ??= await defaultProjectName(root, files);
    } else if (!o.interactive || !p) {
      throw new UsageError(
        `no interactive terminal: use --answers <file>. Required fields: ${REQUIRED_ANSWERS.join(", ")}`,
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
    // In init the only files present are scaffold files Forja never touches, committed or not.
    const allowDirty =
      o.allowDirty ||
      answers.dirtyTree === "allow-untouched" ||
      mode === "init";

    if (!o.interactive || !p) {
      if (!o.approve) {
        o.out(redact(planMarkdown(plan, path.basename(root))));
        o.out(
          `Plan and diff in ${session}\nTo write: run the command again with --approve ${plan.hash}\n`,
        );
        return ExitCode.Ok;
      }
      if (o.approve !== plan.hash)
        throw new UnapprovedPlanError(
          "the plan changed since you reviewed it; review it again",
        );
    } else {
      // Approval loop.
      for (;;) {
        const s = planSummary(plan);
        const conflicts = plan.conflicts.length
          ? `\n${plan.conflicts.map((c) => `⚠ ${c.path}: ${c.message}`).join("\n")}`
          : "";
        p.note(
          `${s.create} create · ${s.merge} merge · ${s.respect} keep${conflicts}\nFull plan: ${path.join(session, "forja-plan.md")}`,
          "Plan",
        );
        const choice = await p.select({
          id: "approve",
          message: "What next?",
          options: [
            { value: "diff", label: "View diff" },
            { value: "edit", label: "Edit answers" },
            {
              value: "apply",
              label: branch
                ? `Approve and write to branch ${branch}`
                : "Approve and write",
            },
            { value: "cancel", label: "Cancel" },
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

    // Write.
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
      `Wrote ${result.written.length} file(s)${result.branch ? ` to branch ${result.branch}` : ""}. No commit.`,
      "Review with `git status` and `git diff`; you make the commit.",
      "Then open Claude Code in this directory and trust the folder: without that, Claude Code ignores the allow permissions and the pre-approved MCP servers (the guard and the deny rules still apply).",
      "Then write your first request, with or without /spec.",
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
