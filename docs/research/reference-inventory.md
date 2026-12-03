# Inventory of the reference project's framework (T-01)

> Source: the reference project, a 2D platform game built with OpenCode (read-only) · 2026-12-02
> Goal: decide what goes into the Forja v0.1.0 core (◆), what stays as a domain example (◇) and what is dropped (✗).
> No game content is copied into Forja; the ◆ items are generalized (project name, commands and domain become variables).

## Summary

| Source | Lines | Destination | Class |
|---|---|---|---|
| `AGENTS.md` | 211 | `templates/core/AGENTS.md` + annexes | ◆ (with ◇ and ✗ parts) |
| `.opencode/agents/orchestrator.md` | 77 | Claude: orchestrator section of `CLAUDE.md` · OpenCode: `orchestrator.md` | ◆ |
| `.opencode/agents/requirement-analyst.md` | 49 | base subagent | ◆ almost verbatim |
| `.opencode/agents/architect.md` | 48 | base subagent | ◆ almost verbatim |
| `.opencode/agents/qa-reviewer.md` | 42 | generic base subagent | ◆ structure · ◇ checklist J01–J08 |
| `.opencode/agents/security-auditor.md` | 149 | base subagent | ◆ checklist · ◇ items 5–6 · permissions derived from the stack |
| `.opencode/agents/physics-dev.md`, `level-designer.md`, `game-designer.md` | 156 | specialist examples (fixtures and docs) | ◇ |
| `.opencode/commands/spec.md`, `feature.md`, `qa.md`, `check.md`, `review-diff.md` | 79 | invocable skills | ◆ |
| `.opencode/commands/docs.md` | 16 | `/docs` skill, only if Context7 is chosen | ◆ conditional |
| `.opencode/skills/feature-development/` (SKILL + 4 templates) | 204 | core skill | ◆ almost verbatim |
| `.opencode/skills/game-qa/SKILL.md` | 42 | `<domain>-qa` template | ◇ (◆ shape) |
| `.opencode/skills/game-physics/`, `level-design/` | 79 | domain examples | ◇ |
| `.opencode/skills/video-creator/` | 32 | — | ✗ unrelated to the framework |
| `.agents/skills/vite/`, `vitest/` | ~30 files | — | ✗ generated third-party skills |
| `opencode.json` | 31 | OpenCode adapter (MVP-2) | ◆ `default_agent` · ✗ specific MCP servers |

## `AGENTS.md` section by section

| § | Content | Destination | Class |
|---|---|---|---|
| intro | "is not a security boundary" | `AGENTS.md` | ◆ |
| 1 | Sources of truth (SPEC, TASKS, code as evidence, discrepancies) | `AGENTS.md` | ◆ |
| 1.5 | "The workshop MVP is the jump" | — | ✗ |
| 2 | Cycle analyze → plan → implement → verify → deliver | `AGENTS.md` | ◆ |
| 3 | Code conventions (JS, physics, original art) | `forja:user id=conventions` block from the interview (Q-09) and stack | ◇ |
| 4 | Working and forbidden commands (`reset --hard`, `clean -fd`, `audit fix --force`, watch) | `AGENTS.md` with commands from `forja.json` | ◆ template |
| 5 | Roles table | `AGENTS.md`, generated from `forja.json.roles` | ◆ |
| 5.1 | Delegation contract | `docs/framework/delegation.md` | ◆ verbatim |
| 5.2 | OpenCode async execution (PR #63382, `sessionID`) | OpenCode adapter; Claude: equivalent version for background subagents | ◆ per runtime |
| 6 | Skills/commands: "a skill grants no permissions", "do not interpolate untrusted arguments" | `AGENTS.md` | ◆ |
| 6.1 | Optional tools with a manual alternative | `docs/framework/tools.md` (only the ones chosen in Q-12) | ◆ conditional |
| 6.2 | MemPalace: lookup and recording | `tools.md`, block if MemPalace is chosen | ◆ conditional |
| 7 | Security and Git | `AGENTS.md` | ◆ |
| 7.1 | Release gate: auditor on the exact SHA, verdict, `sessionID`, invalidation | `docs/framework/release-gate.md` | ◆ verbatim |
| 8 | Feature protocol (classification + 9 steps) | `AGENTS.md` | ◆ + Forja §9.0 |
| 9 | Definition of Done and delivery format | `AGENTS.md` | ◆ verbatim |
| CodeGraph | Block injected by the tool | — (managed by CodeGraph) | ✗ |

## Generalization needed

- The project name → `{{project.name}}`; "new mechanic, screen, level, HUD" → per-vertical or generic list ("behavior, screen, endpoint or contract").
- `npm test`, `npm run build` → `{{commands.test}}`, `{{commands.build}}`; when missing → explicit blocking instruction.
- `security-auditor` permissions: allowlist derived from the stack (`npm audit`, `pip-audit`, `cargo audit`…), `rtk …` variants only if RTK was chosen.
- `security-auditor` items 5–6 (no network at runtime, licensed art) → critical domain rules (Q-09).
- `model: opencode-go/glm-5.3` → no fixed model (`inherit`).

## What the reference project lacks and Forja adds

| Missing in the reference project | Forja |
|---|---|
| Security check at Gate 2 for every change | RF-27 |
| Entry through a free-form prompt without `/spec` | §9.0 |
| Technical write barrier per role (there these are OpenCode permissions; Claude has none per subagent) | `forja-guard.mjs` |
| Automatic consistency validation | `forja doctor` |
| Marked blocks to update without overwriting | §6.4 |

## Differences with the SPEC to resolve

| Topic | Reference project | SPEC v0.4 | Proposal |
|---|---|---|---|
| Feature task IDs | `FT-NN` in `FEAT/TASKS.md` | `T-NN` | Use `FT-NN` in the feature; `T-NN` in the root backlog |
| Verdict format | Its own headers: verdict / scope / findings / residual risks / tests run | own §6.3 | Adopt its structure; `doctor` parses it (English `VERDICT:` in Forja) |
| Orchestrator commit and push | `ask` (the agent proposes, the person approves in the dialog) | `deny` for every agent | **Decision pending** (see below) |
| QA without shell | qa-reviewer without shell; the orchestrator runs tests | same | no change |

### Decision pending: commit at Gate 5

- **deny:** no agent can run `git commit`; the person types it. Maximum guarantee, more friction.
- **ask (like the reference project):** the orchestrator prepares the commit and Claude Code asks the person to confirm before running it. The person still closes the gate. Subagents: always `deny`. `push` and deploy: always `deny`.

> Decided: **ask** (see SPEC §9.1).
