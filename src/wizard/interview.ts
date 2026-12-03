import { formatDiagnostico } from "../commands/diagnose.js";
import type { Diagnostico } from "../diagnose/index.js";
import type { Answers } from "./answers.js";
import type { Option, Prompter } from "./prompter.js";
import {
  type SpecialistSuggestion,
  suggestSpecialists,
  toId,
} from "./suggest.js";

export interface InterviewInput {
  mode: "init" | "adopt";
  diag: Diagnostico | null;
  files: string[];
  projectName: string;
  readme: string | null;
  previous?: Partial<Answers>;
  /** Herramientas opcionales detectadas en el PATH: se preseleccionan en Q-12. */
  installedTools?: string[];
  /** Runtime ya elegido por --runtime: no se pregunta. */
  runtime?: Answers["runtime"];
}

const splitList = (s: string, sep: RegExp = /[;\n]/): string[] =>
  s
    .split(sep)
    .map((x) => x.trim())
    .filter(Boolean);

/** Primera línea de texto de un README que no sea título ni insignia. */
export function readmeSummary(readme: string | null): string {
  if (!readme) return "";
  for (const line of readme.split(/\r?\n/)) {
    const t = line.trim();
    if (
      !t ||
      t.startsWith("#") ||
      t.startsWith("![") ||
      t.startsWith("[![") ||
      t.startsWith("<") ||
      t.startsWith(">")
    ) {
      continue;
    }
    return t.slice(0, 200);
  }
  return "";
}

const STACKS: Record<
  string,
  {
    languages: string[];
    packageManager?: string;
    test?: string;
    build?: string;
  }
> = {
  "typescript-node": {
    languages: ["typescript"],
    packageManager: "npm",
    test: "npm test",
    build: "npm run build",
  },
  python: { languages: ["python"], packageManager: "pip", test: "pytest" },
  go: {
    languages: ["go"],
    packageManager: "go",
    test: "go test ./...",
    build: "go build ./...",
  },
};

function toolOptions(
  installed: readonly string[],
): Option<"context7" | "codegraph" | "mempalace" | "rtk">[] {
  const local = (t: string, what: string) =>
    `${what} · ${installed.includes(t) ? "instalado" : "no encontrado en PATH"}`;
  return [
    {
      value: "context7",
      label: "Context7",
      hint: "documentación de APIs · servicio remoto (MCP)",
    },
    {
      value: "codegraph",
      label: "CodeGraph",
      hint: local("codegraph", "símbolos e impacto (MCP)"),
    },
    {
      value: "mempalace",
      label: "MemPalace",
      hint: local("mempalace", "memoria de decisiones (MCP)"),
    },
    {
      value: "rtk",
      label: "RTK",
      hint: local("rtk", "salidas de shell compactas"),
    },
  ];
}

const ID_RE = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

/**
 * Entrevista del asistente (SPEC §7.0). Solo pregunta lo que no puede derivar;
 * cada pregunta trae un valor por defecto. No escribe nada.
 */
export async function runInterview(
  p: Prompter,
  input: InterviewInput,
): Promise<Answers> {
  const prev = input.previous ?? {};
  const d = input.diag;

  // Q-00 · runtime, siempre primero.
  const runtime =
    input.runtime ??
    (await p.select<Answers["runtime"]>({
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
      initial: prev.runtime ?? "claude-code",
    }));

  const answers: Answers = {
    answersVersion: 1,
    runtime,
    mode: input.mode,
    projectName: prev.projectName ?? input.projectName,
    domain: "",
  };

  // Q-02 · confirmar lo detectado (adopt) o elegir stack (init).
  let test = d?.commands.test?.command ?? null;
  let build = d?.commands.build?.command ?? null;
  let lint = d?.commands.lint?.command ?? null;
  if (d) {
    p.note(formatDiagnostico(d).replace(/^Detectado\n/, ""), "Detectado");
    const ok = await p.select({
      id: "Q-02",
      message: "¿Es correcto?",
      options: [
        { value: "yes", label: "Sí" },
        { value: "edit", label: "Editar comandos" },
      ],
      initial: "yes",
    });
    if (ok === "edit") {
      test =
        (await p.text({
          id: "Q-02.test",
          message: "Comando de tests (vacío = ninguno)",
          initial: test ?? "",
        })) || null;
      build =
        (await p.text({
          id: "Q-02.build",
          message: "Comando de build (vacío = ninguno)",
          initial: build ?? "",
        })) || null;
      lint =
        (await p.text({
          id: "Q-02.lint",
          message: "Comando de lint (vacío = ninguno)",
          initial: lint ?? "",
        })) || null;
    }
  } else {
    const choice = await p.select({
      id: "Q-02",
      message: "Stack del proyecto",
      options: [
        { value: "typescript-node", label: "TypeScript / Node" },
        { value: "python", label: "Python" },
        { value: "go", label: "Go" },
        { value: "other", label: "Otro" },
      ],
      initial: "typescript-node",
    });
    const preset = STACKS[choice];
    if (preset) {
      answers.stack = {
        languages: preset.languages,
        ...(preset.packageManager
          ? { packageManager: preset.packageManager }
          : {}),
      };
      test = preset.test ?? null;
      build = preset.build ?? null;
    } else {
      const lang = await p.text({
        id: "Q-02.lang",
        message: "Lenguaje principal",
        validate: (v) => (v.trim() ? undefined : "obligatorio"),
      });
      answers.stack = { languages: [lang.toLowerCase()] };
    }
  }

  // Q-03 · comandos que faltan.
  if (!test) {
    p.warn("Sin comando de tests la Puerta 2 queda bloqueada.");
    test =
      (await p.text({
        id: "Q-03.test",
        message: "Comando de tests (vacío = ninguno)",
        initial: "",
      })) || null;
  }
  if (!build && d) {
    build =
      (await p.text({
        id: "Q-03.build",
        message: "Comando de build (vacío = ninguno)",
        initial: "",
      })) || null;
  }
  answers.commands = { test, build, lint };

  // Q-05 · dominio.
  answers.domain = await p.text({
    id: "Q-05",
    message: "Describe el proyecto en una frase",
    initial: prev.domain ?? readmeSummary(input.readme),
    validate: (v) => (v.trim() ? undefined : "obligatorio"),
  });

  // Q-06 · usuarios (solo proyecto nuevo).
  if (input.mode === "init") {
    const users = await p.text({
      id: "Q-06",
      message: "¿Quién lo usa? (separados por ;)",
      initial: (prev.users ?? []).join("; "),
    });
    answers.users = splitList(users);
  }

  // Q-07 · prioridades, si no hay SPEC.md previo.
  if (!input.files.includes("SPEC.md")) {
    const p0 = await p.text({
      id: "Q-07",
      message: "¿Qué es imprescindible en la primera versión? (separado por ;)",
      initial: (prev.priorities?.P0 ?? []).join("; "),
    });
    if (p0) answers.priorities = { P0: splitList(p0) };
  }

  // Q-08 · subagentes especialistas.
  const suggested = suggestSpecialists(input.files, test);
  const prevIds = prev.specialists?.map((s) => s.id);
  const byId = new Map<
    string,
    SpecialistSuggestion | NonNullable<Answers["specialists"]>[number]
  >();
  for (const s of suggested) byId.set(s.id, s);
  for (const s of prev.specialists ?? []) byId.set(s.id, s);
  const options: Option<string>[] = [...byId.values()].map((s) => ({
    value: s.id,
    label: s.id,
    hint: `escribe ${s.write.join(", ")}`,
  }));
  options.push({ value: "__add", label: "+ añadir otro…" });
  const picked = await p.multiselect<string>({
    id: "Q-08",
    message:
      options.length > 1
        ? "Subagentes especialistas (según tus carpetas)"
        : "Subagentes especialistas",
    options,
    initial: prevIds ?? suggested.map((s) => s.id),
  });
  const specialists: NonNullable<Answers["specialists"]> = picked
    .filter((id) => id !== "__add")
    .map((id) => {
      const s = byId.get(id) as SpecialistSuggestion;
      return {
        id: s.id,
        description: s.description,
        write: s.write,
        ...(s.bash?.length ? { bash: s.bash } : {}),
      };
    });
  if (picked.includes("__add")) {
    const name = await p.text({
      id: "Q-08.id",
      message: "Nombre del especialista (p. ej. api-dev)",
      validate: (v) =>
        ID_RE.test(toId(v)) ? undefined : "usa letras, números y guiones",
    });
    const write = await p.text({
      id: "Q-08.write",
      message: "Archivos que puede escribir (patrones separados por ;)",
      placeholder: "src/api/**; test/api/**",
      validate: (v) => (splitList(v).length ? undefined : "al menos un patrón"),
    });
    const description = await p.text({
      id: "Q-08.description",
      message: "¿De qué se encarga?",
      initial: `Especialista ${toId(name)}`,
    });
    specialists.push({
      id: toId(name),
      description,
      write: splitList(write),
      ...(test ? { bash: [test, `${test} *`] } : {}),
    });
  }
  answers.specialists = specialists;

  // Q-09 · reglas críticas.
  const rules = await p.text({
    id: "Q-09",
    message: "Reglas críticas del dominio (separadas por ;, vacío si ninguna)",
    initial: (prev.criticalRules ?? []).join("; "),
  });
  answers.criticalRules = splitList(rules);

  // Q-11 · destino del release.
  const hints = d?.releaseHints ?? [];
  if (hints.length === 1 && !prev.releaseTarget) {
    answers.releaseTarget = hints[0] as string;
  } else {
    const target = await p.select({
      id: "Q-11",
      message: "Destino del release",
      options: [
        ...hints.map((h) => ({ value: h, label: h, hint: "detectado" })),
        ...["github-pages", "npm", "docker", "vercel"]
          .filter((h) => !hints.includes(h))
          .map((h) => ({ value: h, label: h })),
        { value: "ninguno", label: "Ninguno por ahora" },
      ],
      initial: prev.releaseTarget ?? hints[0] ?? "ninguno",
    });
    answers.releaseTarget = target;
  }

  // Q-12 · herramientas opcionales.
  type Tool = NonNullable<Answers["optionalTools"]>[number];
  const tools = await p.multiselect<Tool>({
    id: "Q-12",
    message: "Herramientas opcionales (todas tienen alternativa manual)",
    options: toolOptions(input.installedTools ?? []),
    initial: prev.optionalTools ?? ((input.installedTools ?? []) as Tool[]),
  });
  if (tools.length) answers.optionalTools = tools;

  // Q-13 · instrucciones existentes: se conservan íntegras.
  const existing =
    d?.agentConfig.filter(
      (a) => a.kind === "agents-md" || a.kind === "claude-md",
    ) ?? [];
  if (existing.some((a) => !a.path.includes("/"))) {
    answers.existingInstructions = "keep-as-legacy";
    p.info(
      "Tus AGENTS.md / CLAUDE.md actuales se conservan íntegros dentro de un bloque «legado».",
    );
  }

  // Q-14 · cambios sin commit.
  if (d?.git.dirty?.length) {
    answers.dirtyTree = await p.select<"cancel" | "allow-untouched">({
      id: "Q-14",
      message: `Hay ${d.git.dirty.length} archivo(s) sin commit. ¿Qué hago?`,
      options: [
        {
          value: "cancel",
          label: "Cancelar",
          hint: "haz commit o stash y vuelve",
        },
        {
          value: "allow-untouched",
          label: "Seguir",
          hint: "no los toco; si alguno es del marco, me detengo",
        },
      ],
      initial: "cancel",
    });
  }

  return answers;
}
