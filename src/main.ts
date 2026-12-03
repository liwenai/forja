import { Command, CommanderError } from "commander";
import { runAdopt } from "./commands/adopt.js";
import { formatDiagnostico } from "./commands/diagnose.js";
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
  /** ¿Hay terminal interactiva? Por defecto, stdin y stdout son TTY. */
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

/** Código de salida que fija la acción del comando (commander no lo propaga). */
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
      "--answers <archivo>",
      "respuestas sin preguntar (modo no interactivo)",
    )
      .option(
        "--approve <hash>",
        "aprueba el plan con ese hash y escribe (modo no interactivo)",
      )
      .option("--runtime <id>", "runtime destino: claude-code | opencode");
    if (adopt) {
      c.option("--resume", "retoma una adopción interrumpida")
        .option("--branch <nombre>", "rama de escritura", "forja/adopt")
        .option(
          "--allow-dirty",
          "sigue con cambios sin commit en archivos que forja no toca",
        );
    }
    return c;
  };

  const program = new Command()
    .name("forja")
    .description(
      "Desarrollo agéntico gobernado: specs, subagentes con permisos mínimos, puertas de calidad y evidencia.",
    )
    .version(VERSION, "-v, --version", "muestra la versión")
    .helpOption("-h, --help", "muestra la ayuda")
    .enablePositionalOptions()
    .exitOverride()
    .configureOutput({ writeOut: io.out, writeErr: io.err });

  wizardOptions(
    program
      .command("init")
      .description(
        "crea el marco en un proyecto nuevo (asistente interactivo)",
      ),
    false,
  ).action(wizard("init", "."));

  wizardOptions(
    program
      .command("adopt")
      .description(
        "adopta el marco en un proyecto existente (asistente interactivo)",
      ),
    true,
  ).action(wizard("adopt", "."));

  program
    .command("diagnose")
    .description("muestra qué detecta forja en el proyecto, sin escribir nada")
    .argument("[ruta]", "raíz del proyecto", ".")
    .option("--json", "salida legible por máquina")
    .action(async (ruta: string, opts: { json?: boolean }) => {
      const d = await diagnose(ruta);
      io.out(
        opts.json
          ? redact(`${JSON.stringify(d, null, 2)}\n`)
          : formatDiagnostico(d),
      );
    });

  program
    .command("doctor")
    .description("valida la coherencia del marco (solo lectura)")
    .argument("[ruta]", "raíz del proyecto", ".")
    .option("--json", "salida legible por máquina")
    .action(async (ruta: string, opts: { json?: boolean }) => {
      const report = await runDoctor(ruta);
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
    .description("instala la skill /forja para Claude Code")
    .argument("<accion>", "install")
    .option(
      "--project",
      "en .claude/skills/ de este proyecto en vez de en tu usuario",
    )
    .option("--force", "reemplaza una versión distinta")
    .action(
      async (accion: string, opts: { project?: boolean; force?: boolean }) => {
        if (accion !== "install") {
          io.err(`forja skill: acción desconocida «${accion}» (usa install)\n`);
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

/** Ejecuta la CLI y devuelve el código de salida, sin llamar a process.exit. */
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
      `forja: error inesperado: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    return ExitCode.Usage;
  }
}
