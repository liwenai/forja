# SPEC — Forja

> **Status:** draft v0.7 · 2026-12-03 · v0.7: everything in English (CLI, generated framework, docs); Codex listed as a coming runtime · v0.6: T-12 (`.forja/bin/check-security.mjs`, `commands.audit`, orchestrator outside `roles`) · v0.5: T-01 (FT-NN, reference project verdict format, commit with `ask`) · v0.4: changes from T-00 (skills instead of commands, guard by `agent_type`, DOC-13) · v0.3: first question = runtime; Claude Code implemented first; a free-form prompt triggers the full flow (§9.0); security check on every change
> **Sources:** `IDEA.md` (including its adoption, daily workflow and result diagrams)
> **Scope of this document:** full MVP (P0) and requirements of later phases (P1–P3) in enough detail to plan them. Decisions taken by default on open questions are marked **[ASSUMPTION]** and listed in §14.

---

## 1. Vision

> **Goal:** Forja sets up a repository so AI coding agents can only change it through an approved spec, least-privilege roles and verified gates, and checks that it stays that way.

Every feature of Forja must serve this goal. Anything that does not — running agents, hosting services, monitoring live sessions, managing credentials or spend — is out of scope (§1.2).

**Forja** installs and maintains, in a new or existing project, a framework for building software with AI agents:

- specs before code,
- subagents with declared least privilege,
- six quality gates,
- verifiable evidence for every task and every release.

Forja **proposes and the person decides**: it never commits, pushes or deploys.

### 1.1 Goals

| ID    | Goal                                                    | Success measure (MVP)                                                                                                     |
| ----- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| OBJ-1 | Adopt the framework in an existing repo without breaking anything | `forja adopt` on the reference project ends with `forja doctor` green and zero user files overwritten          |
| OBJ-2 | Start a new project with the framework ready            | `forja init` in an empty folder leaves a repo with `doctor` green and `/spec` usable in the chosen runtime                |
| OBJ-3 | Keep the framework consistent over time                 | `forja doctor` detects 100 % of the cases in the fixture suite (§11)                                                      |

### 1.2 Non-goals

- It is not a coding agent and does not replace OpenCode / Claude Code / Cursor / Codex.
- It does not run deployments or manage CI beyond offering `doctor` as a CI step (P1).
- It hosts no services: it is a local CLI plus a skill for the agent.
- It does not monitor agents at runtime: per-agent credentials, rate limits, kill switches, session logs and spend belong to the agent runtime or the infrastructure.
- It does not generate the user's application code.

---

## 2. Users

| Profile                      | Main need                                                         |
| ---------------------------- | ----------------------------------------------------------------- |
| Team already using agents    | Control, auditability and repeatability                           |
| Consultancy / freelancer     | Deliver projects with a verifiable process                        |
| Training (workshops)         | Ready-to-use framework for class                                  |
| Regulated organization       | Know what an agent did, with which permissions and with what evidence |

---

## 3. Glossary

| Term                       | Definition                                                                                                                                           |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Framework**              | Set of files (AGENTS.md, agents, commands, skills, templates, docs) that defines the way of working                                                  |
| **Core** ◆                 | Part of the framework that is the same in every project. Owned by Forja; updated with `forja upgrade`                                                |
| **Derived** ●              | Generated from the repository and `forja.json` (e.g. `opencode.json`, `.opencode/`, `CLAUDE.md`, `.claude/`). Regenerated; not edited by hand        |
| **Interview / user** ◇     | The project's own content (SPEC.md, TASKS.md, specialists, checklists). Forja never overwrites it                                                    |
| **Runtime**                | Target coding agent (Claude Code in MVP-1; OpenCode and Codex next)                                                                                  |
| **Runtime adapter**        | Module that translates the neutral framework description into a runtime's format                                                                     |
| **Gate**                   | Checkpoint that must be closed with evidence or human approval                                                                                       |
| **Classification**         | Fast Track, Feature or Critical                                                                                                                      |
| **Evidence**               | Record of a command that actually ran: command, exit code, date and SHA                                                                              |
| **Marked block**           | Section delimited by `forja:` markers that allows merging without overwriting user content (§6.4)                                                    |

---

## 4. Architecture

```
┌────────────────────────┐        ┌─────────────────────────────┐
│ /forja skill (optional)│        │ forja CLI (deterministic)   │
│ · interview            │──────▶ │ · diagnose  · plan  · apply │
│ · SPEC.md drafting     │ answers│ · doctor    · upgrade       │
│ · adaptation proposal  │  .json │ · add       · export        │
└────────────────────────┘        └──────────────┬──────────────┘
                                                 │
                       ┌─────────────────────────┼─────────────────────┐
                       ▼                         ▼                     ▼
              Core templates             forja.json (truth)    Runtime adapters
              (neutral, versioned)                             (claude-code, opencode, codex)
```

### 4.1 Components

| Component                      | Responsibility                                                                                                                                              | Deterministic                                 |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| **CLI** (`npx @liwen-ai/forja …`)     | Interactive wizard (§7.0), diagnosis, plan and diff computation, writing, merge, `doctor`, `upgrade`                                                        | Yes: same input → same output, byte for byte  |
| **`/forja` skill** (optional)  | From inside the agent: richer interview, drafting the initial `SPEC.md`, reasoned proposal. Produces `answers.json` that the CLI consumes with `--answers`   | No (needs judgment)                           |
| **Core templates**             | Framework described once, runtime-neutral                                                                                                                   | Yes                                           |
| **`forja.json`**               | Source of truth: framework version, stack, commands, roles, permissions, runtimes                                                                           | —                                             |
| **Adapters**                   | Generate each runtime's own files from templates + `forja.json`                                                                                             | Yes                                           |

**Boundary rule:** every disk write is done by the CLI. The skill only produces data (`answers.json`, SPEC.md text) that the CLI validates against a schema before using it.

### 4.2 Tech stack

- Node.js ≥ 20, TypeScript, ESM, distributed on npm as `@liwen-ai/forja` (command `forja`).
- No native dependencies. Minimal dependencies: interactive prompts library (S-8), argument parser, JSON Schema validator, YAML parser.
- Tests: vitest + repository fixtures built in code (`test/helpers/fixtures.ts`).
- Works on Linux, macOS and Windows (normalized paths).

---

## 5. Structure generated in the project

What `forja init` / `forja adopt` leaves (◆ core, ● derived, ◇ interview/user):

```
my-project/
├── AGENTS.md                         ◆ short core: cycle, security, DoD, protocol
├── SPEC.md                           ◇ vision, RF/RNF, P0–P3, architecture
├── TASKS.md                          ◇ T-XX backlog, dependencies, evidence log
├── forja.json                        ● manifest
├── opencode.json                     ● if runtime opencode: default agent + optional MCP
├── .forja/
│   ├── base/                         ● copy of the installed templates (base of the 3-way merge)
│   ├── diagnosis.json                ● last approved diagnosis
│   └── bin/check-security.mjs        ◆ Gate 2 security check (no dependencies)
├── docs/
│   ├── framework/                    ◆ annexes extracted from AGENTS.md
│   │   ├── delegation.md             ◆ delegation contract, async subagents
│   │   ├── release-gate.md           ◆ security-auditor gate
│   │   └── tools.md                  ◆ optional MCP and manual alternative
│   └── specs/
│       ├── README.md                 ◆ FEAT-XXXX convention
│       └── FEAT-0001-slug/           ◇ one folder per Feature / Critical
│           ├── SPEC.md               ◇ what (requirement-analyst)
│           ├── PLAN.md               ◇ how (architect)
│           ├── TASKS.md              ◇ breakdown and status
│           └── VERIFICATION.md       ◇ real evidence and verdict
├── CLAUDE.md                         ● if runtime claude-code: imports AGENTS.md + own ◇ block
├── .claude/                          ● if runtime claude-code (§7.6)
│   ├── settings.json                 ● permissions allow/ask/deny + hook registration
│   ├── agents/                       ◆/◇ 4 base subagents + specialists (orchestrator = main session)
│   ├── skills/                       ◆/◇ /spec /feature /qa /check /review-diff /docs (invocable skills), feature-development, <domain>-qa
│   └── hooks/forja-guard.mjs         ● enforces per-file and per-command permissions
└── .opencode/                        ● if runtime opencode: generated by its adapter
    ├── agents/
    │   ├── orchestrator.md           ◆ subagents computed from forja.json
    │   ├── requirement-analyst.md    ◆ only writes docs/specs/**
    │   ├── architect.md              ◆ only writes docs/specs/**
    │   ├── qa-reviewer.md            ◆ generic; loads the domain checklist
    │   ├── security-auditor.md       ◆ shell commands based on the detected stack
    │   └── <specialist>.md           ◇ e.g. api-dev, physics-dev
    ├── commands/                     ◆ /spec /feature /qa /check /review-diff /docs
    └── skills/
        ├── feature-development/      ◆ flow + 4 templates
        └── <domain>-qa/              ◇ domain checklist (e.g. J01–J08)
```

---

## 6. Data model

### 6.1 `forja.json`

Validated against `schema/forja.schema.json` (shipped with the CLI).

```jsonc
{
  "$schema": "https://…/forja.schema.json",
  "framework": { "version": "0.1.0", "language": "en" },
  "project": { "name": "my-project", "domain": "2D platform video game" },
  "stack": {
    "languages": ["typescript"],
    "packageManager": "npm",
    "frameworks": ["phaser"]
  },
  "commands": {
    "test": "npm test",
    "build": "npm run build",
    "lint": "npm run lint",
    "check": "git diff --check",
    "audit": "npm audit --audit-level=high"
  },
  "roles": [
    {
      "id": "physics-dev",
      "kind": "specialist", // core | specialist
      "description": "Physics and collisions",
      "permissions": {
        "write": ["src/physics/**", "test/physics/**"],
        "bash": ["npm test", "npm run build"]
      }
    }
  ],
  "qaChecklists": ["game-qa"],
  "runtimes": ["claude-code"],
  "release": { "target": "github-pages" },
  "tools": { "optional": ["context7", "codegraph", "mempalace", "rtk"] }
}
```

Rules:

- The `core` roles (requirement-analyst, architect, qa-reviewer, security-auditor) are defined by the core; `forja.json` can only **restrict** their permissions, never widen them.
- The orchestrator is not listed in `roles`: it is the main session, subject to the runtime's permissions and human approval. In Fast Track it implements the change itself.
- `commands.audit` (optional): dependency audit that Gate 2 runs if manifests or lockfiles change.
- No `write` permission can be `**` at the root or include `.git/**`, `forja.json` or `.forja/**`, except for the orchestrator.
- No `bash` permission can include `git commit`, `git push`, deploy commands or the `*` wildcard.

### 6.2 Identifiers

| Element                    | Format                                   | Where             |
| -------------------------- | ---------------------------------------- | ----------------- |
| Functional requirement     | `RF-NN`                                  | SPEC.md           |
| Non-functional requirement | `RNF-NN`                                 | SPEC.md           |
| Task                       | `T-NN` (T-00 reserved for Diagnosis)     | TASKS.md          |
| Feature task               | `FT-NN`                                  | FEAT/TASKS.md     |
| Feature                    | `FEAT-NNNN-slug`                         | docs/specs/       |
| Acceptance criterion       | `FEAT-NNNN/CA-NN`                        | FEAT/SPEC.md      |
| Priority                   | `P0`–`P3`                                | SPEC.md, TASKS.md |

Mandatory traceability chain: **RF → T → FEAT → CA → FT → test → commit**.

### 6.3 Evidence format (TASKS.md and VERIFICATION.md)

```markdown
- [x] T-03 Double jump (RF-04, FEAT-0002) · P1
  - Evidence: `npm test` → exit 0 · 2026-12-02 · sha 3f9c2e1
  - Evidence: `npm run build` → exit 0 · 2026-12-02 · sha 3f9c2e1
```

Release verdict (structure inherited from the reference project; issued by `security-auditor`, and the orchestrator copies it into TASKS.md with the session id):

```text
VERDICT: AUTHORIZED | REJECTED | BLOCKED
SCOPE: <full SHA, 40 characters>, <branch>, <target>
FINDINGS:
- [severity] file:line — evidence, impact and remediation
RESIDUAL RISKS:
TESTS RUN:
SESSION: <session id or agent_id>
```

A `[x]` task without at least one valid `Evidence:` line is a `doctor` error. For frameworks adopted before v0.7, `doctor` also accepts the Spanish tokens (`Evidencia:`, `VEREDICTO`, `AUTORIZADO`…).

### 6.4 Marked blocks

To merge without overwriting user work, every mixed file uses markers:

```markdown
<!-- forja:core id=lifecycle version=0.1.0 -->
… core content, managed by Forja …
<!-- /forja:core -->

<!-- forja:user id=conventions -->
… project content, Forja does not touch it …
<!-- /forja:user -->
```

- Outside markers = user content.
- `upgrade` only rewrites `forja:core` blocks; if the user edited one, a three-way merge is applied (base in `.forja/base/`) and conflicts are presented, never resolved automatically.
- Derived JSON files are regenerated whole (`.claude/settings.json` is merged, keeping the user's entries).

---

## 7. CLI commands

Common conventions:

- **Interactive by default** (§7.0). `--answers <file>` for non-interactive mode (CI, tests, `/forja` skill).
- `--json`: machine-readable output.
- `--dry-run`: computes and shows, does not write. **Default in `adopt` and `upgrade` until confirmed.**
- There is no `--yes` for writes to existing repos: approval is explicit and interactive, or via `--approve <plan-hash>`.
- Exit codes: `0` OK / green · `1` findings (red) · `2` usage or environment error.
- Never runs `git commit`, `git push` or deploy commands.

### 7.0 Interactive wizard (P0)

`npx @liwen-ai/forja` with no arguments opens the wizard: it detects whether the directory is empty (→ `init`) or has code (→ `adopt`) and confirms it with the person. `forja init` and `forja adopt` use the same wizard.

**Principle: ask only what is needed.** First derive everything possible from the repo; only ask what is missing or has low confidence. What was detected is shown for bulk confirmation, not question by question.

**Flow:**

```
◆ Forja · adopt existing project
│
◆ Which agent is this setup for?
│  ● Claude Code
│  ○ OpenCode (coming soon)
│  ○ Codex (coming soon)
│
◇ Detected ──────────────────────────────────────
│  Stack       TypeScript · npm · Phaser
│  Commands    test: npm test · build: npm run build · lint: —
│  CI          GitHub Actions (1 workflow)
│  Agents      CLAUDE.md, .claude/ (3 agents)
│  Git         branch main · 2 uncommitted files
│  ⚠ Secrets   1 possible: .env.example:4 (kind: API key)
│
◆ Is this correct?  ● Yes  ○ Edit
│
◆ Describe the domain in one sentence
│  › 2D platform video game for the browser
│
◆ Suggested specialist subagents (based on src/ folders):   (multi, editable)
│  ◼ physics-dev   writes src/physics/**, test/physics/**
│  ◼ level-dev     writes src/levels/**
│  ◻ + add another…
│
◆ Critical domain rules (one per line, empty to finish)
│  › 60 fps minimum on mobile
│
◆ Release target   ○ GitHub Pages  ○ npm  ○ Docker  ○ Other  ○ None
│
◇ Subagents to create in .claude/agents/
│  base:         requirement-analyst · architect · qa-reviewer · security-auditor
│  specialists:  physics-dev · level-dev
│  orchestrator: main session (CLAUDE.md)
│
◇ Summary → forja-plan.md (12 create · 2 merge · 1 keep)
│
◆ What next?  ○ View diff  ○ Edit answers  ○ Approve and write  ○ Cancel
└
```

**Question catalog** (a question is skipped when it already has a high-confidence answer):

| ID   | Question                                                                             | Skipped if…                                             | Default                                                   |
| ---- | ------------------------------------------------------------------------------------ | ------------------------------------------------------- | --------------------------------------------------------- |
| Q-00 | **First question, always:** setup for Claude Code, OpenCode or Codex? (single choice) | `--answers` or `--runtime`                              | Claude Code (OpenCode and Codex: coming soon)             |
| Q-01 | init or adopt?                                                                       | empty directory or one with obvious code                | derived                                                   |
| Q-02 | Confirm detected stack and commands                                                  | — (always confirmed, in bulk)                           | detected                                                  |
| Q-03 | Missing command (test/build/lint)                                                    | detected                                                | "none" with a warning                                     |
| Q-05 | Domain in one sentence                                                               | `--answers` or README with a clear description (proposed) | proposal from README                                    |
| Q-06 | Users / profiles                                                                     | init: always · adopt: proposed from docs                | —                                                         |
| Q-07 | Initial P0–P3 priorities                                                             | adopt without a previous SPEC.md                        | left as a gap in SPEC.md                                  |
| Q-08 | Specialist subagents and their permissions                                           | —                                                       | suggested from folder structure                           |
| Q-09 | Critical domain rules                                                                | —                                                       | empty allowed                                             |
| Q-10 | Domain QA checklist                                                                  | —                                                       | empty `<domain>-qa` with template                         |
| Q-11 | Release target                                                                       | detected (deploy workflow, `publishConfig`)             | detected / "none"                                         |
| Q-12 | Optional tools (MCP)                                                                 | —                                                       | none                                                      |
| Q-13 | What to do with existing `AGENTS.md`/`CLAUDE.md`                                     | they do not exist                                       | keep in a `legacy` block                                  |
| Q-14 | Uncommitted changes in affected files                                                | clean tree                                              | cancel                                                    |

**Wizard rules:**

- Every question has a reasoned default and help with `?`.
- Ctrl+C or "Cancel" at any point → nothing written to the repo (RF-06).
- Answers saved in the temp folder; `forja adopt --resume` picks up where it left off.
- At the end it offers to save `answers.json` to repeat in another repo or in CI.
- No TTY and no `--answers` → code 2 with the list of missing answers.
- Values typed by the person are data: they are escaped, never interpreted as a template or command.
- Optional `/forja` skill: inside the agent, it runs the same interview in natural language, drafts SPEC.md and calls `forja adopt --answers`.

### 7.1 `forja init` (P0)

New project.

1. Checks that the directory is empty or only contains `.git` and the files a fresh repository is created with (`README`, `LICENSE`, `COPYING`, `.gitignore`, `.gitattributes`); those are left untouched.
2. Launches the interactive wizard (§7.0) or consumes `--answers <file>`.
3. Generates the plan + tree preview.
4. After approval, writes the framework, a draft `SPEC.md` (gaps = questions) and `TASKS.md`.
5. Runs `forja doctor`.

### 7.2 `forja adopt` (P0)

Existing project. Phases (IDEA.md, adoption diagram):

| Phase         | Who                                     | Writes to the repo        | Output                                                   |
| ------------- | --------------------------------------- | ------------------------- | -------------------------------------------------------- |
| ① Diagnosis   | CLI                                     | **No**                    | `diagnosis.json` in a temp directory outside the repo    |
| ② Interview   | Interactive CLI (§7.0) or `/forja` skill | **No**                   | `answers.json` in the same temp folder                   |
| ③ Proposal    | CLI (computation) + skill (drafting)    | **No**                    | `forja-plan.md` + full diff                              |
| Approval      | Person                                  | —                         | hash of the approved plan                                |
| ④ Write       | CLI                                     | Yes, on branch `forja/adopt` | framework files                                       |
| ⑤ Validation  | CLI `doctor`                            | No                        | green/red report                                         |

**① Diagnosis** detects, read-only:

- stack (languages, package manager, frameworks),
- scripts (`package.json`, `Makefile`, `pyproject.toml`, etc.),
- tests and their command,
- CI (`.github/workflows`, `.gitlab-ci.yml`…),
- `git status` (branch, uncommitted changes),
- existing agent configuration (`AGENTS.md`, `CLAUDE.md`, `.claude/`, `.opencode/`, `opencode.json`, `.cursor/`),
- current documentation,
- possible secrets (key patterns, committed `.env` files). **Only path and kind are reported, never the value.**

**② Interview** covers: domain, users, P0–P3 priorities, specialist roles, critical domain rules, runtime(s), release target.

**③ Proposal** (`forja-plan.md`) states for each file: **create**, **merge** (with marked blocks) or **keep** (not touched), plus detected conflicts and broken references. "Adjust" loop until the person approves or edits the plan.

**④ Write**:

- Requires a git repo. If files the plan touches have uncommitted changes → aborts with a message (code 2). `--allow-dirty` only if the touched files are clean.
- Creates and switches to the `forja/adopt` branch (fails if it exists, unless `--branch <name>`).
- Core ◆: AGENTS.md, agents, commands, skills, templates.
- Derived ●: `forja.json` and, for each chosen runtime, its files (`CLAUDE.md` + `.claude/`; `opencode.json` + `.opencode/`), with permissions based on the stack.
- Existing → merge by marked sections; **never overwritten**. A previous `AGENTS.md` is kept whole inside a `forja:user id=legacy` block.
- Draft `SPEC.md` (if it did not exist) with gaps marked as questions.
- `TASKS.md` with **T-00 Diagnosis** closed with its evidence (hash of `diagnosis.json`).
- Leaves the changes uncommitted.

**⑤** `forja doctor`; if red, go back to ④ with the fixes ("red: fix" loop).

End: "Ready to work with `/spec`".

### 7.3 `forja doctor` (P0)

Read-only. Checks:

| ID     | Check                                                                                                                                                        | Severity |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------- |
| DOC-01 | `forja.json` valid against the schema and a known framework version                                                                                          | error    |
| DOC-02 | Broken references: links and paths cited in framework `.md` files that do not exist                                                                          | error    |
| DOC-03 | Orphan IDs: RF without a task, task citing a nonexistent RF/FEAT, duplicate IDs                                                                              | error    |
| DOC-04 | `[x]` tasks without valid evidence (§6.3)                                                                                                                    | error    |
| DOC-05 | Excessive permissions: broad `write`, `bash` with wildcard, commit/push/deploy allowed, two agents writing to the same pattern                               | error    |
| DOC-06 | Releases recorded without a verdict, or with an incomplete SHA                                                                                               | error    |
| DOC-07 | `forja.json` commands that do not exist in the project (missing script)                                                                                      | error    |
| DOC-08 | Out-of-sync derived files: `.claude/`, `.mcp.json` or the ● block of `CLAUDE.md` do not match what `forja.json` would generate                               | error    |
| DOC-09 | Unbalanced markers or duplicate `id`                                                                                                                         | error    |
| DOC-10 | `forja:core` blocks modified relative to `.forja/base/`                                                                                                      | warning  |
| DOC-11 | FEAT folder missing any of the 4 files, or closed FEAT without VERIFICATION.md with a verdict                                                                | error    |
| DOC-12 | Possible committed secrets                                                                                                                                   | warning  |
| DOC-13 | Invalid subagent and skill frontmatter: broken YAML, missing `name`/`description`, unknown fields, omitted `tools`, `Agent` in a subagent's `tools`          | error    |

Output: list grouped by ID with file and line, and a green/red summary. With `--json`, one object per finding `{id, severity, file, line, message}`.

### 7.4 `forja upgrade` (P1)

- Downloads/uses the new version of the core templates.
- Three-way merge **only in ◆ blocks** (base = `.forja/base/`, ours = current file, theirs = new template).
- ◇ sections are not touched. ● derived files are regenerated.
- Shows the diff and conflicts; writes after approval on branch `forja/upgrade-<version>`.
- Updates `.forja/base/` and `framework.version`.

### 7.5 `forja add agent <role>` / `forja add skill <domain>` (P1)

- `add agent`: creates a specialist with per-file and per-command permissions, registers it in `forja.json` and in the orchestrator; checks that it does not overlap write access with another agent (principle 4).
- `add skill`: creates a `<domain>-qa` domain checklist loaded by the generic `qa-reviewer`.

### 7.6 Runtime adapters (P0)

All start from the same neutral description (templates + `forja.json`). Only the chosen runtimes are generated.

| Neutral concept                   | OpenCode                              | Claude Code                                                                                                                                                                     |
| --------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Project instructions              | `AGENTS.md`                           | `CLAUDE.md` importing `@AGENTS.md` + own ◇ block                                                                                                                                |
| Orchestrator                      | `.opencode/agents/orchestrator.md`    | main session, defined in `CLAUDE.md`                                                                                                                                            |
| Base agent / specialist           | `.opencode/agents/<role>.md`          | `.claude/agents/<role>.md` (subagent: `name`, `description`, `tools`)                                                                                                           |
| Commands `/spec` …                | `.opencode/commands/`                 | `.claude/skills/<n>/SKILL.md` (commands were merged into skills)                                                                                                                |
| Skills                            | `.opencode/skills/`                   | `.claude/skills/<name>/SKILL.md`                                                                                                                                                |
| Command permissions               | agent permissions / `opencode.json`   | `.claude/settings.json` → `permissions.allow` / `deny` (e.g. `Bash(npm test)`)                                                                                                  |
| Per-file write permissions        | agent permissions                     | `tools` restricted per subagent + `PreToolUse` hook (`forja-guard.mjs`) that identifies the role by `agent_type` and blocks `Edit`/`Write`/`NotebookEdit` outside its patterns  |
| Commit (Gate 5)                   | `ask` in the orchestrator             | `ask`: `Bash(git commit *)`: the orchestrator prepares it and the person confirms in the dialog. Subagents: the guard blocks it                                                 |
| Always forbidden                  | push, deploy                          | `deny`: `Bash(git push *)`, deploy + the guard inspects `Bash` (deny rules are bypassed with `git -C . push`)                                                                   |

Codex (T-32) will use `AGENTS.md` as its instructions file, with equivalent permissions and security check where Codex allows it.

Claude Code notes:

- **Orchestrator = main session.** Gates 1 and 5 require the person in the conversation, so the orchestrator is not a file in `.claude/agents/`: it is the role `CLAUDE.md` assigns to the main session. No generated subagent includes `Agent` in `tools`: only the orchestrator delegates. It classifies, delegates to the subagents, runs Gate 2 and records evidence. OpenCode does get an `orchestrator.md`.
- **Subagents Forja creates** in `.claude/agents/`: `requirement-analyst`, `architect`, `qa-reviewer`, `security-auditor` + one file per Q-08 specialist. Each with a `description` saying when to use it, minimal `tools` and write patterns in `forja.json`.
- Read-only roles (`qa-reviewer`, `security-auditor`) do not get `Edit`/`Write`.
- `forja-guard.mjs` reads `forja.json`, has no dependencies and fails closed: if it cannot decide, it blocks. Role = `agent_type` from the hook input; no `agent_type` = orchestrator. In `Bash`: push and deploy blocked in any form; commit blocked in subagents and forced to `ask` (human confirmation) in the orchestrator, also in forms like `git -C . commit`. It blocks with `exit 2` and the reason on stderr; it forces confirmation with `permissionDecision: "ask"`.
- `settings.json` permissions are session-wide; what is specific to each role lives in the subagent's `tools` and in the guard.
- Existing `CLAUDE.md`: its content moves into a `forja:user id=legacy` block (Q-13).
- Formats verified in `docs/research/claude-code-formats.md` (T-00, 2026-12-02).

### 7.7 `forja export --runtime <name>` (P2)

Generates the same framework for Cursor or Codex from `forja.json`, or adds an MVP runtime to a project that did not have it, without touching the derived files of other runtimes.

---

## 8. Functional requirements

| ID    | Requirement                                                                                                                                                                  | Priority | Acceptance criteria                                                                                                     |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------- |
| RF-01 | `forja init` creates the full framework in an empty project from an interview                                                                                                | P0       | §5 tree generated; `doctor` green; `SPEC.md` with marked gaps                                                           |
| RF-02 | `forja adopt` diagnoses an existing repo without writing to it                                                                                                               | P0       | Working tree hash identical before and after ①–③                                                                        |
| RF-03 | The diagnosis detects stack, scripts, tests, CI, git status, agent config, docs and possible secrets                                                                         | P0       | Node, Python and monorepo fixtures detected correctly; secrets reported without value                                   |
| RF-04 | The interview collects domain, users, P0–P3, specialists, critical rules, runtimes and release target, and produces a valid `answers.json`                                   | P0       | `answers.json` validates against the schema; same result via CLI wizard, skill or `--answers`                           |
| RF-05 | `adopt` presents `forja-plan.md` with create/merge/keep per file and the full diff                                                                                           | P0       | Every file in the diff appears classified; conflicts and broken refs listed                                             |
| RF-06 | Nothing is written to the repo before explicit approval of the plan                                                                                                          | P0       | Test: aborting at approval leaves the repo intact                                                                       |
| RF-07 | Writing happens on its own branch and does not overwrite user content                                                                                                        | P0       | Branch `forja/adopt` created; previous content preserved byte for byte outside ◆ blocks                                 |
| RF-08 | `TASKS.md` is generated with T-00 Diagnosis closed with evidence                                                                                                             | P0       | `doctor` DOC-04 does not flag it                                                                                        |
| RF-09 | The OpenCode adapter generates `opencode.json` and `.opencode/` (agents, commands, skills) with the permissions from `forja.json`                                           | P0       | Loaded by OpenCode without errors; permissions translated 1:1                                                           |
| RF-21 | The Claude Code adapter generates `CLAUDE.md` and `.claude/` (subagents, commands, skills, `settings.json`, hooks) with the permissions from `forja.json` (§7.6)            | P0       | Claude Code loads subagents and commands; writes outside patterns blocked by the hook; commit/push denied               |
| RF-22 | The CLI is interactive by default and only asks what it cannot derive (§7.0)                                                                                                 | P0       | In the `node-simple/` fixture the wizard asks ≤ 8 things; every question has a default; Ctrl+C writes nothing           |
| RF-23 | Non-interactive mode with `--answers` for CI and tests; no TTY and no `--answers` fails with code 2 stating what is missing                                                  | P0       | Golden files identical between interactive mode and the equivalent `--answers`                                          |
| RF-10 | `forja doctor` runs DOC-01…DOC-13 and returns green/red with an exit code                                                                                                    | P0       | 100 % of §11 fixtures detected; no false positives on a clean repo                                                      |
| RF-11 | The core includes AGENTS.md, 5 base agents, commands `/spec /feature /qa /check /review-diff /docs`, the `feature-development` skill with 4 templates and `docs/framework/` annexes | P0 | Present and with valid references                                                                                     |
| RF-12 | The orchestrator classifies into Fast Track / Feature / Critical and escalates when in doubt                                                                                | P0       | Rules written in AGENTS.md (§9.1)                                                                                       |
| RF-24 | The wizard's first question is the runtime and it decides which adapter is used                                                                                             | P0       | With `--runtime claude-code` nothing for other runtimes is generated                                                    |
| RF-25 | Forja creates the base subagents and the chosen specialists, with least privilege                                                                                            | P0       | 4 base subagents + N specialists in `.claude/agents/`; DOC-05 green                                                     |
| RF-26 | A natural-language prompt, without a command, enters the flow: it is classified and turned into a formal specification before touching code (§9.0)                          | P0       | A test prompt produces `FEAT-NNNN/SPEC.md` with RF and CA, and stops at Gate 1                                          |
| RF-27 | Deterministic security check at Gate 2 for every class of change                                                                                                            | P0       | Secret planted in a fixture → Gate 2 red                                                                                |
| RF-13 | The protocol applies the 6 gates according to classification (§9.2)                                                                                                        | P0       | Rules written in AGENTS.md and `release-gate.md`                                                                        |
| RF-14 | `forja upgrade` updates the core with a three-way merge without touching ◇ sections                                                                                         | P1       | A fixture with an edited ◆ block produces a presented conflict, not an overwrite                                        |
| RF-15 | `forja add agent` / `add skill` add specialists and checklists                                                                                                              | P1       | Registered in `forja.json` and the orchestrator; DOC-05 green                                                           |
| RF-16 | `forja doctor` usable as a CI step (`--json`, no TTY)                                                                                                                       | P1       | GitHub Actions workflow example in the docs                                                                             |
| RF-17 | `forja export --runtime` for Cursor and Codex; add a runtime to an existing project                                                                                         | P2       | Each adapter with its output fixture                                                                                    |
| RF-18 | Templates per vertical (games, APIs, SaaS)                                                                                                                                  | P2       | Selectable in the interview                                                                                             |
| RF-19 | Catalog of domain checklists                                                                                                                                                 | P3       | —                                                                                                                       |
| RF-20 | Flow metrics: time per gate, QA rework, derived from TASKS/VERIFICATION                                                                                                     | P3       | —                                                                                                                       |

---

## 9. Work protocol installed by the core

The CLI does not run this: it is the content Forja writes into `AGENTS.md`, agents and commands (IDEA.md, daily workflow diagram).

### 9.0 Entry: from prompt to formal specification

- The person writes the request in natural language, with or without `/spec`. `CLAUDE.md` requires the orchestrator to treat **every** change request as an entry to the flow; questions or explanations that do not change code stay out.
- The orchestrator classifies (§9.1) and announces the class before doing anything.
- **Feature / Critical:** `requirement-analyst` turns the prompt into a formal `FEAT-NNNN/SPEC.md`: context, numbered RF/RNF, verifiable `CA-NN` acceptance criteria, out of scope and open questions. No line of code before Gate 1.
- **Fast Track:** light spec in `TASKS.md` (a `T-NN` task with an acceptance criterion and expected test). If the change grows beyond Fast Track limits, it is reclassified.
- Every `CA-NN` must end up with a test that covers it; `qa-reviewer` checks it at Gate 3.

Example:

```
You:  add double jump to the character
Orch: Class: Feature (changes a mechanic). Launching requirement-analyst…
      → docs/specs/FEAT-0009-double-jump/SPEC.md   (RF-01, RF-02 · CA-01…CA-04)
      → docs/specs/FEAT-0009-double-jump/PLAN.md   (architect: impact on physics, risks)
      GATE 1 · Do you approve spec + plan? Questions: double jump underwater too?
You:  yes, not underwater
Orch: physics-dev implements + tests → Gate 2 (tests, build, diff, security) ✓
      qa-reviewer → Gate 3 ✓ · VERIFICATION.md with evidence
      GATE 5 · Do you approve the commit?
```

### 9.1 Classification (`/spec`)

| Class          | Criterion                                                          | Route                                                                                                                                                 |
| -------------- | ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Fast Track** | Copy, styles, fixes; ≤ 2 files; no contract changes                | Orchestrator implements the minimal change + relevant test → Gate 2 (includes security check) → evidence in TASKS.md (no FEAT folder) → Gate 5         |
| **Feature**    | New mechanic, screen, behavior or contract                         | Full route with FEAT folder                                                                                                                           |
| **Critical**   | Architecture, security, dependencies, data, deploy                 | Full route + Gate 4                                                                                                                                   |

When in doubt, escalate.

### 9.2 Feature / Critical route

1. `requirement-analyst` writes `FEAT-N/SPEC.md` (only `docs/specs/**`).
2. `architect` writes `FEAT-N/PLAN.md`: impact and risks (only `docs/specs/**`).
3. **Gate 1 · Scope**: the person approves spec + plan + questions. Changes → back to 1.
4. The orchestrator writes `FEAT-N/TASKS.md`. One writer per file.
5. Specialists implement + tests, with permissions limited to their files.
6. **Gate 2 · Deterministic**: the orchestrator runs test · build · `git diff --check` + **security check**: secret search in the diff and, if dependencies changed, a package manager audit (`npm audit` or the stack's equivalent). Red → back to 5.
7. `qa-reviewer` (read-only) reviews the stable diff + domain checklist.
8. **Gate 3 · QA**: no blocking findings. Findings → back to 5.
9. **Gate 4 · Security**: `security-auditor`, only for Critical.
10. Real evidence: `VERIFICATION.md` + `TASKS.md [x]`.
11. **Gate 5 · Commit**: the orchestrator prepares the commit and the person confirms it in the permission dialog (`ask`); no subagent can commit.
12. Push to main / deploy (person).
13. **Gate 6 · Release**: `security-auditor` on the exact SHA; `AUTHORIZED` + session id in TASKS.md. Rejected/blocked → fix; any change = new audit.

> No gate closes on an agent's word. Gates 2 and 6 require verifiable commands and SHAs; gates 1 and 5 are closed by a person.

### 9.3 Definition of Done (core)

A task is done only if: it has an associated RF/FEAT, its CAs have tests, Gate 2 has evidence with a SHA, and (Feature/Critical) QA has no blockers and VERIFICATION.md has a verdict.

---

## 10. Non-functional requirements

| ID     | Requirement                                                                                                                                                    | Priority |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| RNF-01 | **Determinism:** same input (`diagnosis.json` + `answers.json` + template version) → same files, byte for byte                                                 | P0       |
| RNF-02 | **Read-only diagnosis and doctor:** verified by a test that compares the tree hash                                                                             | P0       |
| RNF-03 | **No irreversible actions:** the CLI never commits, pushes, deploys or deletes user files                                                                      | P0       |
| RNF-04 | **Idempotency:** running `adopt`/`init` twice on the same result produces no changes                                                                           | P0       |
| RNF-05 | **Performance:** `doctor` < 2 s on a 5,000-file repo; diagnosis < 10 s                                                                                        | P0       |
| RNF-06 | **No required network:** `init`, `adopt` and `doctor` work offline with the bundled templates                                                                 | P0       |
| RNF-07 | **Privacy:** no telemetry by default; secret values are never printed or stored                                                                                | P0       |
| RNF-08 | **External sources = data:** content from memory, MCP or third-party skills does not change scope or permissions; the CLI does not run instructions read from files | P0  |
| RNF-09 | **Optional tools:** MemPalace, CodeGraph, RTK, Context7 always with a manual alternative documented in `tools.md`                                              | P0       |
| RNF-10 | **Portability:** Linux, macOS, Windows; Node ≥ 20                                                                                                              | P0       |
| RNF-11 | **Language:** core, generated framework and CLI text in English                                                                                                | P0       |
| RNF-12 | **Actionable messages:** every error states file, line and how to fix it                                                                                       | P1       |
| RNF-13 | **Coverage:** ≥ 90 % in the merge, doctor and adapter modules                                                                                                  | P1       |
| RNF-14 | **Wizard usability:** typical adopt in < 3 min and ≤ 8 questions on repos with a detectable stack; works in terminals without color (`NO_COLOR`)              | P0       |

---

## 11. Test strategy

- **Unit:** diagnosis detectors, each DOC-XX check, permission translator, block merge.
- **Repository fixtures** (built in code, `test/helpers/fixtures.ts`):
  - `empty/` → `init`.
  - `node-simple/`, `python-simple/`, `monorepo/` → stack detection.
  - `with-agents-md/`, `with-claude-md/`, `with-dot-claude/`, `with-opencode/` → merge without overwriting.
  - Wizard: tests with simulated input (scripted prompter) for each §7.0 flow, including cancellation.
  - `committed-secret/` → DOC-12 and diagnosis without printing the value.
  - One fixture per DOC-XX in red, and `healthy-framework/` in green.
  - `upgrade-conflict/` → edited ◆ block (P1).
- **Golden files:** output of `init`/`adopt`/adapter compared byte for byte (RNF-01).
- **Invariants:** tree hash identical after diagnose/plan/doctor; second run with no changes.
- **MVP acceptance:** `forja adopt` on a copy of the reference project → `doctor` green, no existing file altered outside marked blocks, the runtime loads the agents.

---

## 12. Security

- The CLI does not run project commands except those listed in `forja.json` and only when the person asks (`doctor` does **not** run them: it only checks they exist).
- Core permissions with least privilege (§6.1); `forja.json` can only restrict them.
- No subagent can commit, push or deploy. The orchestrator only commits with explicit human confirmation (`ask`, Gate 5); push and deploy are always done by the person.
- Secret diagnosis: only path, line and kind.
- `answers.json` produced by the agent is validated against the schema; text fields are written as data (escaped), never interpreted as a template or command.
- Templates ship inside the npm package; `upgrade` verifies the integrity of the downloaded package.

---

## 13. Roadmap

| Phase     | Scope                                                                                                                                                                                                       | RF                                    |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| **MVP-1** | Interactive `init`, `adopt`, `doctor` **for Claude Code**; subagents; prompt → spec → gates flow; the reference project as the `adopt` test case. In Q-00, OpenCode and Codex appear as "coming soon"       | RF-01…RF-08, RF-10…RF-13, RF-21…RF-27 |
| **MVP-2** | OpenCode adapter; Q-00 enables OpenCode                                                                                                                                                                     | RF-09                                 |
| **P1**    | `upgrade` with three-way merge, `add agent/skill`, `doctor` in CI                                                                                                                                           | RF-14…RF-16                           |
| **P2**    | Codex and Cursor adapters; templates per vertical                                                                                                                                                           | RF-17, RF-18                          |
| **P3**    | Catalog of domain checklists; flow metrics                                                                                                                                                                  | RF-19, RF-20                          |

---

## 14. Decisions and open questions

### 14.1 Assumptions taken (review)

| #   | Assumption                                                                                                                                              | Alternative                                          |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| S-1 | **Decided:** Claude Code first (MVP-1), then OpenCode (MVP-2) and Codex; runtime chosen in the first question                                          | —                                                    |
| S-2 | **Decided:** core and CLI in English (`framework.language: "en"`)                                                                                       | —                                                    |
| S-3 | **Decided:** TypeScript + Node ≥ 20, npm package `@liwen-ai/forja`, command `forja`                                                                           | —                                                    |
| S-4 | Diagnosis and interview are stored in a temp directory outside the repo until approval, to satisfy "nothing is written before approving"               | Store them in `.forja/`, ignored by git              |
| S-5 | **Decided:** the CLI is interactive by default; the `/forja` skill is optional and feeds `--answers`                                                   | —                                                    |
| S-9 | **Decided:** commit with `ask` in the orchestrator (like the reference project); subagents cannot commit; push/deploy always by the person                                | —                                                    |
| S-8 | Prompts library: `@clack/prompts`                                                                                                                       | `inquirer` / `enquirer`                              |
| S-6 | `doctor` does not run tests or build; it only checks consistency                                                                                        | `--run` flag that runs the Gate 2 commands           |
| S-7 | A previous `AGENTS.md` is kept whole in a `forja:user id=legacy` block                                                                                  | Propose a per-section migration in the plan          |

### 14.2 Open (from the idea document)

- [x] Final name: Forja (npm `@liwen-ai/forja`).
- [x] MVP runtimes: Claude Code first, then OpenCode and Codex.
- [x] Core language: English (see S-2).
- [x] License: MIT.

### 14.3 To verify before implementing

- [ ] Exact format of OpenCode agents, commands, skills and permissions (frontmatter, `opencode.json`), checked against its current docs. Blocks RF-09.
- [ ] Codex instruction and permission model. Blocks RF-17 for Codex.
- [x] Current Claude Code format → `docs/research/claude-code-formats.md` (T-00).
- [x] Actual content of the reference project's framework as the source of core v0.1.0 → `docs/research/reference-inventory.md` (T-01).

---

## 15. Traceability matrix (MVP)

| Goal         | RF                                       | Component                                  | Tests                                                                                  |
| ------------ | ---------------------------------------- | ------------------------------------------ | -------------------------------------------------------------------------------------- |
| OBJ-1        | RF-02, RF-03, RF-05, RF-06, RF-07, RF-08 | CLI adopt, diagnose, plan, apply           | `with-*` fixtures, hash invariant, reference project acceptance                                      |
| OBJ-2        | RF-01, RF-04, RF-11                      | CLI init, /forja skill, templates          | `empty/` fixture, golden files                                                         |
| OBJ-3        | RF-10                                    | CLI doctor                                 | one fixture per DOC-XX, `healthy-framework/`                                           |
| OBJ-1, OBJ-2 | RF-09, RF-21, RF-12, RF-13               | OpenCode and Claude Code adapters, core    | loading in the runtimes, AGENTS.md review                                              |
| OBJ-1, OBJ-2 | RF-22, RF-23, RF-24                      | interactive wizard                         | scripted input, golden files interactive = `--answers`                                 |
| OBJ-1, OBJ-2 | RF-25, RF-26, RF-27                      | Claude Code subagents, §9 protocol         | test prompt → FEAT SPEC.md + stop at Gate 1; planted secret → Gate 2 red               |
