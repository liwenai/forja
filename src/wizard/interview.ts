import { formatDiagnosis } from "../commands/diagnose.js";
import type { Diagnosis } from "../diagnose/index.js";
import type { Answers } from "./answers.js";
import type { Option, Prompter } from "./prompter.js";
import {
  type SpecialistSuggestion,
  suggestSpecialists,
  toId,
} from "./suggest.js";

export interface InterviewInput {
  mode: "init" | "adopt";
  diag: Diagnosis | null;
  files: string[];
  projectName: string;
  readme: string | null;
  previous?: Partial<Answers>;
  /** Optional tools found on PATH: preselected in Q-12. */
  installedTools?: string[];
  /** Runtime already chosen with --runtime: not asked. */
  runtime?: Answers["runtime"];
}

const splitList = (s: string, sep: RegExp = /[;\n]/): string[] =>
  s
    .split(sep)
    .map((x) => x.trim())
    .filter(Boolean);

/** First text line of a README that is not a heading or badge. */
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
    `${what} · ${installed.includes(t) ? "installed" : "not found on PATH"}`;
  return [
    {
      value: "context7",
      label: "Context7",
      hint: "API docs · remote service (MCP)",
    },
    {
      value: "codegraph",
      label: "CodeGraph",
      hint: local("codegraph", "symbols and impact (MCP)"),
    },
    {
      value: "mempalace",
      label: "MemPalace",
      hint: local("mempalace", "decision memory (MCP)"),
    },
    {
      value: "rtk",
      label: "RTK",
      hint: local("rtk", "compact shell output"),
    },
  ];
}

const ID_RE = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

/**
 * Wizard interview (SPEC §7.0). Asks only what it cannot derive;
 * every question has a default. Writes nothing.
 */
export async function runInterview(
  p: Prompter,
  input: InterviewInput,
): Promise<Answers> {
  const prev = input.previous ?? {};
  const d = input.diag;

  // Q-00 · runtime, always first.
  const runtime =
    input.runtime ??
    (await p.select<Answers["runtime"]>({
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
      initial: prev.runtime ?? "claude-code",
    }));

  const answers: Answers = {
    answersVersion: 1,
    runtime,
    mode: input.mode,
    projectName: prev.projectName ?? input.projectName,
    domain: "",
  };

  // Q-02 · confirm what was detected (adopt) or choose a stack (init).
  let test = d?.commands.test?.command ?? null;
  let build = d?.commands.build?.command ?? null;
  let lint = d?.commands.lint?.command ?? null;
  if (d) {
    p.note(formatDiagnosis(d).replace(/^Detected\n/, ""), "Detected");
    const ok = await p.select({
      id: "Q-02",
      message: "Is this correct?",
      options: [
        { value: "yes", label: "Yes" },
        { value: "edit", label: "Edit commands" },
      ],
      initial: "yes",
    });
    if (ok === "edit") {
      test =
        (await p.text({
          id: "Q-02.test",
          message: "Test command (empty = none)",
          initial: test ?? "",
        })) || null;
      build =
        (await p.text({
          id: "Q-02.build",
          message: "Build command (empty = none)",
          initial: build ?? "",
        })) || null;
      lint =
        (await p.text({
          id: "Q-02.lint",
          message: "Lint command (empty = none)",
          initial: lint ?? "",
        })) || null;
    }
  } else {
    const choice = await p.select({
      id: "Q-02",
      message: "Project stack",
      options: [
        { value: "typescript-node", label: "TypeScript / Node" },
        { value: "python", label: "Python" },
        { value: "go", label: "Go" },
        { value: "other", label: "Other" },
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
        message: "Main language",
        validate: (v) => (v.trim() ? undefined : "required"),
      });
      answers.stack = { languages: [lang.toLowerCase()] };
    }
  }

  // Q-03 · missing commands.
  if (!test) {
    p.warn("Without a test command, Gate 2 stays blocked.");
    test =
      (await p.text({
        id: "Q-03.test",
        message: "Test command (empty = none)",
        initial: "",
      })) || null;
  }
  if (!build && d) {
    build =
      (await p.text({
        id: "Q-03.build",
        message: "Build command (empty = none)",
        initial: "",
      })) || null;
  }
  answers.commands = { test, build, lint };

  // Q-05 · domain.
  answers.domain = await p.text({
    id: "Q-05",
    message: "Describe the project in one sentence",
    initial: prev.domain ?? readmeSummary(input.readme),
    validate: (v) => (v.trim() ? undefined : "required"),
  });

  // Q-06 · users (new project only).
  if (input.mode === "init") {
    const users = await p.text({
      id: "Q-06",
      message: "Who uses it? (separated by ;)",
      initial: (prev.users ?? []).join("; "),
    });
    answers.users = splitList(users);
  }

  // Q-07 · priorities, if there is no SPEC.md yet.
  if (!input.files.includes("SPEC.md")) {
    const p0 = await p.text({
      id: "Q-07",
      message: "What is essential in the first version? (separated by ;)",
      initial: (prev.priorities?.P0 ?? []).join("; "),
    });
    if (p0) answers.priorities = { P0: splitList(p0) };
  }

  // Q-08 · specialist subagents.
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
    hint: `writes ${s.write.join(", ")}`,
  }));
  options.push({ value: "__add", label: "+ add another…" });
  const picked = await p.multiselect<string>({
    id: "Q-08",
    message:
      options.length > 1
        ? "Specialist subagents (based on your folders)"
        : "Specialist subagents",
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
      message: "Specialist name (e.g. api-dev)",
      validate: (v) =>
        ID_RE.test(toId(v)) ? undefined : "use letters, numbers and hyphens",
    });
    const write = await p.text({
      id: "Q-08.write",
      message: "Files it may write (patterns separated by ;)",
      placeholder: "src/api/**; test/api/**",
      validate: (v) =>
        splitList(v).length ? undefined : "at least one pattern",
    });
    const description = await p.text({
      id: "Q-08.description",
      message: "What is it responsible for?",
      initial: `Specialist ${toId(name)}`,
    });
    specialists.push({
      id: toId(name),
      description,
      write: splitList(write),
      ...(test ? { bash: [test, `${test} *`] } : {}),
    });
  }
  answers.specialists = specialists;

  // Q-09 · critical rules.
  const rules = await p.text({
    id: "Q-09",
    message: "Critical domain rules (separated by ;, empty if none)",
    initial: (prev.criticalRules ?? []).join("; "),
  });
  answers.criticalRules = splitList(rules);

  // Q-11 · release target.
  const hints = d?.releaseHints ?? [];
  if (hints.length === 1 && !prev.releaseTarget) {
    answers.releaseTarget = hints[0] as string;
  } else {
    const target = await p.select({
      id: "Q-11",
      message: "Release target",
      options: [
        ...hints.map((h) => ({ value: h, label: h, hint: "detected" })),
        ...["github-pages", "npm", "docker", "vercel"]
          .filter((h) => !hints.includes(h))
          .map((h) => ({ value: h, label: h })),
        { value: "none", label: "None for now" },
      ],
      initial: prev.releaseTarget ?? hints[0] ?? "none",
    });
    answers.releaseTarget = target;
  }

  // Q-12 · optional tools.
  type Tool = NonNullable<Answers["optionalTools"]>[number];
  const tools = await p.multiselect<Tool>({
    id: "Q-12",
    message: "Optional tools (each has a manual alternative)",
    options: toolOptions(input.installedTools ?? []),
    initial: prev.optionalTools ?? ((input.installedTools ?? []) as Tool[]),
  });
  if (tools.length) answers.optionalTools = tools;

  // Q-13 · existing instructions: kept intact.
  const existing =
    d?.agentConfig.filter(
      (a) => a.kind === "agents-md" || a.kind === "claude-md",
    ) ?? [];
  if (existing.some((a) => !a.path.includes("/"))) {
    answers.existingInstructions = "keep-as-legacy";
    p.info(
      "Your current AGENTS.md / CLAUDE.md are kept intact inside a «legacy» block.",
    );
  }

  // Q-14 · uncommitted changes.
  if (d?.git.dirty?.length) {
    answers.dirtyTree = await p.select<"cancel" | "allow-untouched">({
      id: "Q-14",
      message: `${d.git.dirty.length} file(s) are uncommitted. What should I do?`,
      options: [
        {
          value: "cancel",
          label: "Cancel",
          hint: "commit or stash, then come back",
        },
        {
          value: "allow-untouched",
          label: "Continue",
          hint: "I won't touch them; if one belongs to the framework, I stop",
        },
      ],
      initial: "cancel",
    });
  }

  return answers;
}
