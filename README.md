<p align="center">
  <img src="assets/logo.png" alt="Forja" width="440">
</p>

# Forja

> **Forja sets up a repository so AI coding agents can only change it through an approved spec, least-privilege roles and verified gates, and checks that it stays that way.**

One command installs it (`forja adopt` or `forja init`), one command checks it (`forja doctor`). Available for **Claude Code**; **OpenCode** and **Codex** are next:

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

## What Forja is not

- **Not an agent.** Your agent (Claude Code, OpenCode, Codex) does the work; Forja defines the rules it works under.
- **Not a platform.** No server, no account, no telemetry. It's a local CLI that writes files to your repo and checks them.
- **Not runtime monitoring.** Per-agent credentials, rate limits, spend tracking and session logs belong to your agent runtime or your infrastructure.

## The development workflow Forja sets up

<p align="center">
  <img src="assets/workflow.svg" alt="Forja workflow: request, spec and plan, Gate 1 scope, build, Gates 2 to 4 checks, QA and security, Gate 5 commit, push and deploy, Gate 6 release, production">
</p>

Every requirement is traceable end to end: requirement → task → feature → acceptance criterion → test → commit. Any red gate sends the work back to Build.

## Context7, CodeGraph, MemPalace and RTK, wired in for you

Forja doesn't just generate agents: it connects them to the tools that make them better, with the right permissions for each role.

| | What your agents get | How Forja wires it |
|---|---|---|
| **[Context7](https://context7.com)** | Up-to-date, version-specific library docs instead of guesses from training data. | Registers the MCP server, pre-approves it and adds a `/docs` skill; `architect`, `security-auditor` and the specialists can use it. |
| **[CodeGraph](https://github.com/colbymchenry/codegraph)** | A map of your codebase: symbols, callers and dependencies, without reading file after file. | Registers `codegraph serve --mcp` as a read-only tool for every subagent, including `qa-reviewer`. |
| **[MemPalace](https://github.com/MemPalace/mempalace)** | Long-term project memory: past decisions and context that survive between sessions. | Registers `mempalace-mcp`; searching is allowed, saving always asks you first. |
| **[RTK](https://github.com/rtk-ai/rtk)** | Compact command output (tests, errors, git), so fewer tokens go to noise and more to the task. | Allows the `rtk` variants of your allowed commands (`rtk test`, `rtk err`, `rtk git …`). `forja-guard` checks the real command behind it: `rtk git push` is denied like `git push`. |

Context7, CodeGraph and MemPalace are MCP servers; RTK is a shell proxy. Pick them in the wizard (installed tools are preselected). `forja doctor` checks they stay configured, and every tool has a documented manual alternative, so none is required. Memory and docs are treated as data: they never change scope or permissions.

## Supported agents

| Agent | Status | What Forja generates |
|---|---|---|
| Claude Code | ✅ Available | `CLAUDE.md`, `.claude/agents/`, `.claude/skills/`, `.claude/settings.json`, `forja-guard` hook, `.mcp.json` |
| OpenCode | 🚧 Planned (next release) | `opencode.json` and `.opencode/` agents, commands and skills, with the same per-role permissions |
| Codex | 🚧 Planned | `AGENTS.md`-based setup with the same specs, gates and evidence |

All three share the same core: `AGENTS.md`, `forja.json`, specs, quality gates and `forja doctor`. The wizard's first question is which agent you're setting up.

> npm package: `@liwen-ai/forja`; command: `forja`.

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
npm install -g @liwen-ai/forja   # installs the `forja` command
# or without installing:
npx @liwen-ai/forja
```

> The package is named `@liwen-ai/forja`. Don't run `npx forja`: the `forja` package on npm belongs to a different project.

From source: `git clone https://github.com/liwenai/forja.git && cd forja && npm install && npm pack && npm install -g ./liwen-ai-forja-0.1.0.tgz`.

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

## Setting up the tools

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

### Releasing

Releases are published to npm from GitHub Actions ([`publish.yml`](.github/workflows/publish.yml)) with npm trusted publishing: no token is stored, and each version carries a provenance attestation.

```bash
npm version patch          # or minor / major: bumps package.json and creates the tag
git push liwenai main --follow-tags
```

The workflow checks that the tag matches `package.json`, runs lint, typecheck and tests, and publishes.

## License

[MIT](LICENSE)
