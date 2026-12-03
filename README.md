<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.png">
    <img src="assets/logo.png" alt="Forja" width="420">
  </picture>
</p>

# Forja

Forja installs and maintains a **governed agentic development** framework for **Claude Code, OpenCode and Codex** in your repository:

- Your request becomes a **formal spec** before any code is written.
- Work is done by **subagents** with least-privilege permissions.
- Every change goes through **6 quality gates** backed by **verifiable evidence**.

```text
You: add a double jump to the character
     → Class: Feature
     → requirement-analyst writes docs/specs/FEAT-0001-double-jump/SPEC.md (RF, CA)
     → architect writes PLAN.md
     → GATE 1: do you approve the spec and plan?   (no code yet)
     → physics-dev implements and tests only its own files
     → GATE 2: tests, build, diff and security check
     → GATE 3: qa-reviewer reviews the diff
     → GATE 5: do you approve the commit?          (you push and deploy)
```

## The development workflow Forja sets up

```mermaid
flowchart TD
  REQ(["💬 You write a request<br/>in natural language"]) --> CLS{"Orchestrator classifies<br/>(when in doubt, escalate)"}

  CLS -->|Fast Track<br/>copy, styles, small fix| FIX["Orchestrator makes the<br/>minimal change + test"]
  CLS -->|Feature / Critical| SPEC["requirement-analyst<br/>FEAT-N/SPEC.md · RF + acceptance criteria"]

  SPEC --> PLAN["architect<br/>FEAT-N/PLAN.md · impact and risks"]
  PLAN --> G1{{"🔒 Gate 1 · Scope<br/>you approve spec + plan"}}
  G1 -. changes .-> SPEC
  G1 --> IMPL["Specialist subagents<br/>implement + test<br/>only inside their own files"]

  IMPL --> G2{{"⚙️ Gate 2 · Deterministic<br/>tests · build · diff · secrets · audit"}}
  FIX --> G2
  G2 -. red .-> IMPL
  G2 --> G3{{"🔍 Gate 3 · QA<br/>read-only review vs. domain checklist"}}
  G3 -. findings .-> IMPL
  G3 --> G4{{"🛡️ Gate 4 · Security<br/>security-auditor · Critical only"}}
  G4 --> EV["📋 Evidence recorded<br/>command · exit code · date · SHA"]
  EV --> G5{{"✅ Gate 5 · Commit<br/>you approve it"}}
  G5 --> PUSH(["You push and deploy"])
  PUSH --> G6{{"🚀 Gate 6 · Release<br/>audit of the exact SHA"}}
  G6 -->|AUTHORIZED| PROD(["Production"])
  G6 -. REJECTED / BLOCKED .-> IMPL

  classDef you fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
  classDef agent fill:#ede9fe,stroke:#7c3aed,color:#4c1d95
  classDef gate fill:#ffedd5,stroke:#ea580c,color:#7c2d12
  classDef done fill:#dcfce7,stroke:#16a34a,color:#14532d
  class REQ,PUSH you
  class CLS,FIX,SPEC,PLAN,IMPL,EV agent
  class G1,G2,G3,G4,G5,G6 gate
  class PROD done
```

**What this guarantees**

- **No code without an approved scope:** Feature and Critical work starts with a formal spec and plan, and stops at Gate 1 until you approve them.
- **Least privilege, enforced:** each subagent can only write its own files and run its own commands. The `forja-guard` hook blocks everything else, including `git push` in any form.
- **Evidence, not claims:** a task closes only with a command that actually ran, with its exit code, date and SHA. `forja doctor` flags any task without it.
- **You stay in control:** a person closes gates 1 and 5. Forja and its agents never push or deploy.
- **Traceable end to end:** requirement → task → feature → acceptance criterion → test → commit.

## Supported agents

| Agent | Status | What Forja generates |
|---|---|---|
| Claude Code | ✅ Available | `CLAUDE.md`, `.claude/agents/`, `.claude/skills/`, `.claude/settings.json`, `forja-guard` hook, `.mcp.json` |
| OpenCode | 🚧 Planned (next release) | `opencode.json` and `.opencode/` agents, commands and skills, with the same per-role permissions |
| Codex | 🚧 Planned | `AGENTS.md`-based setup with the same specs, gates and evidence |

All three share the same core: `AGENTS.md`, `forja.json`, specs, quality gates and `forja doctor`. The wizard's first question is which agent you're setting up.

> npm package: `forjacli`; command: `forja`.

## What it adds to your repo

| File | Purpose |
|---|---|
| `AGENTS.md`, `CLAUDE.md` | The project protocol. The main Claude Code session acts as the orchestrator. |
| `.claude/agents/` | `requirement-analyst`, `architect`, `qa-reviewer`, `security-auditor` and the specialists you choose. Each one gets only the tools it needs, and none can launch other subagents. |
| `.claude/skills/` | `/spec`, `/feature`, `/qa`, `/check`, `/review-diff`, `/docs` (with Context7) and a QA checklist for your domain. |
| `.claude/settings.json` | Permissions derived from your commands. Commits require confirmation; push, publish and deploy are denied. |
| `.claude/hooks/forja-guard.mjs` | The actual enforcement: each subagent can only write its own files and run its own commands. |
| `.forja/bin/check-security.mjs` | Gate 2: scans the diff for secrets and audits dependencies when they change. |
| `.mcp.json` | Context7, CodeGraph and MemPalace, if you choose them. |
| `forja.json` | The source of truth: roles, permissions, commands and tools. |
| `SPEC.md`, `TASKS.md`, `docs/` | Created only if they don't exist. Your content is never overwritten. |

Forja **never commits**. It writes to a `forja/adopt` branch so you can review everything with `git diff`.

## Installation

Requires Node.js ≥ 20 and git.

```bash
npm install -g forjacli   # installs the `forja` command
# or without installing:
npx forjacli
```

> The package is named `forjacli`. Don't run `npx forja`: the `forja` package on npm belongs to a different project.

From source: `git clone https://github.com/galvarado/forja.git && cd forja && npm install && npm pack && npm install -g ./forjacli-0.1.0.tgz`.

## Usage

```bash
forja                # wizard: chooses between a new project and adopting an existing one
forja adopt          # adopts the framework in a project that already has code
forja init           # new project in an empty directory
forja diagnose       # shows what Forja detects, without writing anything
forja doctor         # checks the framework for consistency (13 checks)
```

**How the wizard works:**

1. It first asks which agent the setup is for: Claude Code (available), OpenCode or Codex (coming soon).
2. It shows what it detected (stack, commands, CI) and only asks for what's missing.
3. It suggests specialists based on your folders and shows the plan: what will be created, merged and kept as is.
4. You can view the diff and edit your answers. Nothing is written until you approve.
5. After approving, open Claude Code in the project and **trust the folder**. Without that, Claude Code ignores the `allow` permissions and the pre-approved MCP servers (the guard and the `deny` rules still apply). Then write your first request, with or without `/spec`.

**Without an interactive terminal (CI or scripts):**

```bash
forja adopt --answers answers.json                  # shows the plan and its hash
forja adopt --answers answers.json --approve <hash> # writes only if the plan hasn't changed
forja doctor --json                                 # exit 0 when green, 1 when red
```

Required fields in `answers.json`: `answersVersion` (1), `runtime` (`claude-code`), `mode` (`adopt` or `init`) and `domain`. The full schema is in [`schema/answers.schema.json`](schema/answers.schema.json).

## Optional tools

None of them is required, and each has a manual alternative. The wizard detects the ones you have installed and preselects them.

| Tool | What Forja sets up | What you do | Without it |
|---|---|---|---|
| Context7 | Remote MCP server, used by `architect`, `security-auditor`, specialists and `/docs`. | Nothing. | Official or local documentation. |
| CodeGraph | MCP server `codegraph serve --mcp`, read-only for every subagent. | Run `codegraph init` and add `.codegraph/` to `.gitignore`. | `grep`, `glob` and targeted reads. |
| MemPalace | MCP server `mempalace-mcp`. Searching is allowed; saving asks for confirmation. | Run `mempalace init`. | Reading `SPEC.md`, `TASKS.md` and the docs. |
| RTK | Allows `rtk test`, `rtk err` and `rtk git …` for your allowed commands. | Install `rtk`. | The original commands. |

`forja-guard` always checks the real command behind RTK: `rtk git push` is denied just like `git push`.

## Security

- **Subagents** never commit, push or deploy. The orchestrator prepares the commit and Claude Code asks you to confirm it.
- **The guard** blocks, in any form:
  - push and deploy, including `git -C . push` or `timeout 5 git push`;
  - `reset --hard`, `rm -rf` and `audit fix --force`;
  - writes to `.git`, `forja.json` and the framework's own configuration.
- **`diagnose` and `doctor`** are read-only.
- **Secrets** are reported only as file, line and type, never their value.

## Development

```bash
npm install
npm run lint && npm run typecheck && npm test
npm run coverage   # ≥ 90 % threshold for merge, doctor and adapters
npm run build && node dist/cli.js --help
```

The specification is in [SPEC.md](SPEC.md) and the plan in [TASKS.md](TASKS.md). End-to-end tests with real Claude Code sessions are documented in [docs/research/flow-test.md](docs/research/flow-test.md) and [docs/research/reference-acceptance.md](docs/research/reference-acceptance.md).

## License

[MIT](LICENSE)
