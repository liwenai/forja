import { Command, CommanderError } from "commander";
import { runAdopt } from "./commands/adopt.js";
import { formatDiagnosis } from "./commands/diagnose.js";
import { installSkill } from "./commands/skill.js";
import { ExitCode } from "./core/exit-codes.js";
import { Output, shouldUseColor } from "./core/output.js";
import { redact } from "./core/redact.js";
import { diagnose } from "./diagnose/index.js";
import { formatDoctor, runDoctor } from "./doctor/index.js";
import { VERSION } from "./version.js";
import { ClackPrompter, type Prompter } from "./wizard/prompter.js";

export interface Io {
  out: (text: string) => void;
  err: (text: string) => void;
  /** Is there an interactive terminal? By default, stdin and stdout are TTYs. */
  interactive?: boolean;
  prompter?: Prompter;
}

const defaultIo: Io = {
  out: (text) => process.stdout.write(text),
  err: (text) => process.stderr.write(text),
};

interface WizardOpts {
  answers?: string;
  approve?: string;
  runtime?: string;
  resume?: boolean;
  branch?: string;
  allowDirty?: boolean;
}

/** Exit code set by the command action (commander does not propagate it). */
let actionCode: number = ExitCode.Ok;

export function createProgram(io: Io = defaultIo): Command {
  const interactive =
    io.interactive ??
    (Boolean(process.stdin.isTTY) && Boolean(process.stdout.isTTY));
  const wizard =
    (mode: "init" | "adopt" | null, root: string) =>
    async (opts: WizardOpts) => {
      actionCode = await runAdopt({
        root,
        mode,
        ...(opts.answers ? { answers: opts.answers } : {}),
        ...(opts.approve ? { approve: opts.approve } : {}),
        ...(opts.runtime ? { runtime: opts.runtime } : {}),
        ...(opts.resume ? { resume: true } : {}),
        branch: opts.branch ?? "forja/adopt",
        ...(opts.allowDirty ? { allowDirty: true } : {}),
        interactive,
        prompter: interactive ? (io.prompter ?? new ClackPrompter()) : null,
        out: io.out,
        err: io.err,
      });
    };
  const wizardOptions = (c: Command, adopt: boolean): Command => {
    c.option(
      "--answers <file>",
      "answers without prompting (non-interactive mode)",
    )
      .option(
        "--approve <hash>",
        "approve the plan with that hash and write (non-interactive mode)",
      )
      .option(
        "--runtime <id>",
        "target runtime: claude-code | opencode | codex",
      );
    if (adopt) {
      c.option("--resume", "resume an interrupted adoption")
        .option("--branch <name>", "branch to write to", "forja/adopt")
        .option(
          "--allow-dirty",
          "continue with uncommitted changes in files forja does not touch",
        );
    }
    return c;
  };

  const program = new Command()
    .name("forja")
    .description(
      "Governed agentic development: specs, least-privilege subagents, quality gates and evidence.",
    )
    .version(VERSION, "-v, --version", "show the version")
    .helpOption("-h, --help", "show help")
    .enablePositionalOptions()
    .exitOverride()
    .configureOutput({ writeOut: io.out, writeErr: io.err });

  wizardOptions(
    program
      .command("init")
      .description(
        "create the framework in a new project (interactive wizard)",
      ),
    false,
  ).action(wizard("init", "."));

  wizardOptions(
    program
      .command("adopt")
      .description(
        "adopt the framework in an existing project (interactive wizard)",
      ),
    true,
  ).action(wizard("adopt", "."));

  program
    .command("diagnose")
    .description(
      "show what forja detects in the project, without writing anything",
    )
    .argument("[path]", "project root", ".")
    .option("--json", "machine-readable output")
    .action(async (root: string, opts: { json?: boolean }) => {
      const d = await diagnose(root);
      io.out(
        opts.json
          ? redact(`${JSON.stringify(d, null, 2)}\n`)
          : formatDiagnosis(d),
      );
    });

  program
    .command("doctor")
    .description("check the framework for consistency (read-only)")
    .argument("[path]", "project root", ".")
    .option("--json", "machine-readable output")
    .action(async (root: string, opts: { json?: boolean }) => {
      const report = await runDoctor(root);
      if (opts.json)
        io.out(
          redact(`${JSON.stringify(report, null, 2)}
`),
        );
      else {
        const o = new Output({
          write: io.out,
          color: io.interactive ?? shouldUseColor(),
        });
        io.out(redact(formatDoctor(report, (t, st) => o.style(t, st))));
      }
      actionCode = report.ok ? ExitCode.Ok : ExitCode.Findings;
    });

  program
    .command("skill")
    .description("install the /forja skill for Claude Code")
    .argument("<action>", "install")
    .option(
      "--project",
      "into this project's .claude/skills/ instead of your user folder",
    )
    .option("--force", "replace a different version")
    .action(
      async (action: string, opts: { project?: boolean; force?: boolean }) => {
        if (action !== "install") {
          io.err(`forja skill: unknown action «${action}» (use install)\n`);
          actionCode = ExitCode.Usage;
          return;
        }
        actionCode = await installSkill({
          project: Boolean(opts.project),
          force: Boolean(opts.force),
          cwd: process.cwd(),
          out: io.out,
          err: io.err,
        });
      },
    );

  wizardOptions(program, true).action(wizard(null, "."));

  return program;
}

/** Runs the CLI and returns the exit code, without calling process.exit. */
export async function main(
  argv: readonly string[],
  io: Io = defaultIo,
): Promise<number> {
  const program = createProgram(io);
  actionCode = ExitCode.Ok;
  try {
    await program.parseAsync([...argv], { from: "user" });
    return actionCode;
  } catch (error) {
    if (error instanceof CommanderError) {
      if (
        error.code === "commander.helpDisplayed" ||
        error.code === "commander.version"
      ) {
        return ExitCode.Ok;
      }
      return error.exitCode === 0 ? ExitCode.Ok : ExitCode.Usage;
    }
    io.err(
      `forja: unexpected error: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    return ExitCode.Usage;
  }
}
