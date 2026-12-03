# TASKS — Forja · MVP-1 (Claude Code)

> **Source:** `SPEC.md` v0.3 · **Scope:** MVP-1 (§13): interactive `init`, `adopt` and `doctor` for Claude Code; subagents; prompt → spec → gates flow.
> **Outside this backlog:** MVP-2 (OpenCode adapter, RF-09), P1–P3.

## Conventions

- Format: `- [ ] T-NN Title (RF/RNF) · priority · dep: T-NN`.
- **Done when** = the task's acceptance criterion.
- A task is only marked `[x]` with at least one evidence line (SPEC §6.3):
  `- Evidence: \`<command>\` → exit 0 · YYYY-MM-DD · sha <7+>`
- One writer per file: two tasks in parallel do not touch the same module.

## Milestones

| Milestone        | Tasks       | Visible result                                                                      |
| ---------------- | ----------- | ----------------------------------------------------------------------------------- |
| H0 · Unblock     | T-00, T-01  | Claude Code formats verified; source core inventoried                               |
| H1 · Foundations | T-02 … T-04 | Repo with empty CLI, schemas and tested utilities                                   |
| H2 · Diagnosis   | T-05 … T-09 | `forja adopt` shows the "Detected" block without writing anything                   |
| H3 · Generation  | T-10 … T-17 | Plan, diff and write on the `forja/adopt` branch for Claude Code                    |
| H4 · Wizard      | T-18 … T-22 | `npx @liwen-ai/forja` complete, interactive and with `--answers`                           |
| H5 · Doctor      | T-23 … T-25 | `forja doctor` green/red with DOC-01…DOC-13                                         |
| H6 · Validation  | T-26 … T-30 | Golden files, prompt → spec flow tested, acceptance on the reference project         |

Critical path: T-00 → T-12 → T-13 → T-16 → T-17 → T-22 → T-29.

---

## H0 · Unblock

- [x] T-00 Verify current Claude Code formats (RF-21) · P0 · dep: —
  - Subagent frontmatter (`name`, `description`, `tools`, `model`), `.claude/commands/`, `.claude/skills/<n>/SKILL.md`, `permissions.allow/deny` syntax in `settings.json`, `PreToolUse` hook input/output, `@AGENTS.md` import in `CLAUDE.md`, and confirm that a subagent cannot launch subagents.
  - Done when: `docs/research/claude-code-formats.md` with a minimal example of each format, a link to the official docs and the date consulted. Differences with SPEC §7.6 noted as proposed SPEC changes.
  - Evidence: `docs/research/claude-code-formats.md` · code.claude.com sources consulted, changes applied in SPEC v0.4 · 2026-12-02 · sha 3cb7dc6

- [x] T-01 Inventory the reference project's framework as the source of core v0.1.0 (RF-11) · P0 · dep: —
  - Done when: `docs/research/reference-inventory.md` lists each source file (AGENTS.md, agents, commands, skill, 4 templates, checklist J01–J08) and classifies it as core ◆, domain-specific ◇ or dropped, with a reason.
  - Evidence: `docs/research/reference-inventory.md` · read AGENTS.md, 8 agents, 6 commands, 5 skills and 4 templates · 2026-12-02 · sha 0489124

## H1 · Foundations

- [x] T-02 Repo scaffold (RNF-10) · P0 · dep: —
  - TypeScript, ESM, Node ≥ 20, vitest, linter, `bin: forja`, `@clack/prompts` (S-8), CI on Linux/macOS/Windows.
  - Done when: `npx @liwen-ai/forja --version` and `npm test` pass in CI on all 3 systems.
  - Evidence: CI run 47036187543 (ubuntu, macos, windows × Node 20, 22) → success · 2026-12-02 · sha d4000bd

- [x] T-03 JSON schemas and validation (RF-04, §6.1) · P0 · dep: T-02
  - `forja.schema.json`, `answers.schema.json`, `diagnosis.schema.json`. §6.1 rules: core roles can only be restricted; `write` without root `**`, `.git/**`, `forja.json`, `.forja/**`; `bash` without commit/push/deploy or `*`.
  - Done when: tests with valid and invalid cases per rule; error messages with the field path.
  - Evidence: `npm run lint && npm run typecheck && npm test` → exit 0 (79 tests) · 2026-12-02 · sha a83d339

- [x] T-04 Base utilities (RNF-01, RNF-02, RNF-07, RNF-12) · P0 · dep: T-02
  - Single write layer (every write goes through a `Writer` that requires an approved plan), path normalization, working tree hash, temp directory outside the repo, exit codes 0/1/2, `NO_COLOR` output, secret redaction in logs.
  - Done when: a test shows that without an approved plan the `Writer` throws; hash stable across OSes.
  - Evidence: `npm run lint && npm run typecheck && npm test` → exit 0 (79 tests) · 2026-12-02 · sha a83d339

## H2 · Diagnosis (read-only)

- [x] T-05 Detect the stack (RF-03) · P0 · dep: T-03, T-04
  - Languages, package manager, frameworks (Node and Python at minimum) and monorepos.
  - Done when: fixtures `node-simple/`, `python-simple/`, `monorepo/` detected correctly.
  - Evidence: `npm run lint && npm run typecheck && npm test` → exit 0 (105 tests) · 2026-12-02 · sha 44ef8fa

- [x] T-06 Detect commands, tests and CI (RF-03, DOC-07) · P0 · dep: T-05
  - `package.json` scripts, `Makefile`, `pyproject.toml`; test/build/lint command; GitHub Actions and GitLab CI workflows; likely release target (Q-11).
  - Done when: each fixture produces the expected commands in `diagnosis.json`.
  - Evidence: `npm run lint && npm run typecheck && npm test` → exit 0 (105 tests) · 2026-12-02 · sha 44ef8fa

- [x] T-07 Detect git, agent configuration and docs (RF-03, Q-13, Q-14) · P0 · dep: T-04
  - Branch, uncommitted changes, `AGENTS.md`, `CLAUDE.md`, `.claude/`, `.opencode/`, `.cursor/`, existing docs.
  - Done when: fixtures `with-agents-md/`, `with-claude-md/`, `with-dot-claude/` reported with their paths.
  - Evidence: `npm run lint && npm run typecheck && npm test` → exit 0 (105 tests) · 2026-12-02 · sha 44ef8fa

- [x] T-08 Detect possible secrets without exposing values (RF-03, RNF-07, DOC-12) · P0 · dep: T-04
  - Common key patterns and committed `.env` files. Only path, line and kind.
  - Done when: fixture `committed-secret/` detected, and a test that searches for the secret value in all output (stdout, JSON, temp) does not find it.
  - Evidence: `npm run lint && npm run typecheck && npm test` → exit 0 (105 tests) · 2026-12-02 · sha 44ef8fa

- [x] T-09 Assemble `diagnosis.json` and read-only invariant (RF-02, RNF-02) · P0 · dep: T-05 … T-08
  - Done when: a test compares the tree hash before and after the diagnosis on every fixture; `diagnosis.json` validates against the schema and lives only in the temp folder.
  - Evidence: `npm run lint && npm run typecheck && npm test` → exit 0 (105 tests) · 2026-12-02 · sha 44ef8fa

## H3 · Generation for Claude Code

- [x] T-10 Deterministic template engine (RNF-01, §12) · P0 · dep: T-03
  - Substitution with mandatory escaping of user values; no code evaluation; stable order; normalized line endings.
  - Done when: same input → same bytes in 100 runs; injection test (values with `{{`, `<!--`, backticks, `$()`) is written literally.
  - Evidence: `npm run lint && npm run typecheck && npm test` → exit 0 (147 tests) · 2026-12-02 · sha 77f102e

- [x] T-11 Marked blocks and merge (RF-07, §6.4, DOC-09) · P0 · dep: T-10
  - Parser and validator for `forja:core` / `forja:user`; create / merge / keep decisions; previous content of `AGENTS.md`/`CLAUDE.md` in a `forja:user id=legacy` block.
  - Done when: merge fixtures preserve byte for byte everything outside ◆ blocks; unbalanced markers → clear error.
  - Evidence: `npm run lint && npm run typecheck && npm test` → exit 0 (147 tests) · 2026-12-02 · sha 77f102e

- [x] T-12 Core content v0.1.0, runtime-neutral (RF-11, RF-12, RF-13, RF-26, RF-27) · P0 · dep: T-01
  - `AGENTS.md` (cycle, security, DoD, §9 protocol including §9.0 "every change prompt enters the flow"), `docs/framework/{delegation,release-gate,tools}.md`, `docs/specs/README.md`, 4 FEAT templates (SPEC, PLAN, TASKS, VERIFICATION), commands `/spec /feature /qa /check /review-diff /docs`, `feature-development` skill, definitions of the 4 base subagents, project `SPEC.md` and `TASKS.md` templates.
  - Includes the Gate 2 security check script (secrets in the diff + dependency audit if they changed), with no dependencies. Path: `.forja/bin/check-security.mjs` (SPEC §5).
  - Done when: human review of the content approved (Gate 1 of this task) and every internal reference resolves.
  - Progress: templates in `templates/core/`, 41 tests (full/minimal render, markers, references, privileges, Gate 2 script) · sha 6f9180c.
  - Evidence: human review approved (Gate 1) · 2026-12-02 · sha 6f9180c

- [x] T-13 Claude Code adapter: instructions, subagents, commands and skills (RF-21, RF-25) · P0 · dep: T-00, T-10, T-12
  - `CLAUDE.md` (orchestrator = main session, imports `@AGENTS.md`), `.claude/agents/` (4 base + specialists from `forja.json`, minimal `tools`; `qa-reviewer` and `security-auditor` without Edit/Write), `.claude/skills/` (including `/spec` … as invocable skills). No subagent with `Agent` in `tools`.
  - Done when: golden files of the `empty/` fixture; Claude Code lists the subagents and commands without errors (evidence: screenshot or output).
  - Evidence: `claude -p` in the generated repo → exit 0 · loads 6 subagents, 7 skills and 3 MCP (docs/research/flow-test.md) · 2026-12-03 · sha 14854a1

- [x] T-14 Claude Code adapter: permissions in `settings.json` (RF-21, DOC-05) · P0 · dep: T-13
  - `allow` from `forja.json.commands` and role permissions; `ask` for `git commit` (Gate 5, S-9); fixed `deny` for push and deploy.
  - Done when: 1:1 translation test per role; `git commit` in `ask`; `git push` always in `deny`.
  - Evidence: `npm run lint && npm run typecheck && npm test` → exit 0 (257 tests) · 2026-12-02 · sha c447c1c

- [x] T-15 `forja-guard.mjs` hook (RF-21, §12) · P0 · dep: T-00, T-14
  - Reads `forja.json`; role from `agent_type` (none = orchestrator); blocks `Edit`/`Write`/`NotebookEdit` outside the role's patterns and push/deploy in `Bash` in any form (`git -C . push`); commit blocked in subagents and forced to `ask` in the orchestrator; fails closed; no dependencies.
  - Done when: tests with simulated hook inputs: an allowed write passes, one outside the pattern is blocked, an unreadable `forja.json` blocks.
  - Evidence: `npm run lint && npm run typecheck && npm test` → exit 0 (257 tests) · 2026-12-02 · sha c447c1c

- [x] T-16 Plan and diff (RF-05, RF-06) · P0 · dep: T-11, T-13, T-14
  - Computes create / merge / keep per file, conflicts and broken references; generates `forja-plan.md`, the full diff and the plan hash.
  - Done when: every file in the diff appears classified; the hash changes if any byte of the plan changes.
  - Evidence: `npm run lint && npm run typecheck && npm test` → exit 0 (269 tests) · 2026-12-02 · sha 4e1390e

- [x] T-17 Write on its own branch (RF-07, RF-08, RNF-03, RNF-04) · P0 · dep: T-16
  - Requires a git repo and an approved plan (hash); aborts if affected files have uncommitted changes (scoped `--allow-dirty`); creates `forja/adopt` (or `--branch`); writes; saves `.forja/base/` and `.forja/diagnosis.json`; project `TASKS.md` with T-00 Diagnosis closed with evidence. Never commits.
  - Done when: idempotency test (second run changes nothing); test confirming there are no new commits; existing branch → code 2.
  - Evidence: `npm run lint && npm run typecheck && npm test` → exit 0 (269 tests) · 2026-12-02 · sha 4e1390e

## H4 · Interactive wizard

- [x] T-18 Wizard framework (RF-22, RNF-14) · P0 · dep: T-02, T-04
  - Flow with `@clack/prompts`; help with `?`; cancel at any step without writing; answers in the temp folder; `--resume`; offer to save `answers.json` at the end.
  - Done when: a test with scripted stdin cancels at each step and checks the repo is intact.
  - Evidence: `npm run lint && npm run typecheck && npm test` → exit 0 (282 tests) · 2026-12-03 · sha 0142adf

- [x] T-19 Question catalog Q-00…Q-14 (RF-04, RF-24) · P0 · dep: T-09, T-18
  - Q-00 runtime first (Claude Code active; OpenCode and Codex shown as "coming soon"); skip rules and defaults from SPEC §7.0; bulk confirmation of what was detected; summary of subagents to create.
  - Done when: in `node-simple/` the wizard asks ≤ 8 questions; every question has a default.
  - Evidence: `npm run lint && npm run typecheck && npm test` → exit 0 (282 tests) · 2026-12-03 · sha 0142adf

- [x] T-20 Specialist suggester (RF-25, Q-08) · P0 · dep: T-05
  - Proposes specialist subagents and their write patterns from the folder structure; editable; checks that two specialists do not share write access.
  - Done when: a fixture with `src/physics`, `src/levels` suggests `physics-dev` and `level-dev` without overlap.
  - Evidence: `npm run lint && npm run typecheck && npm test` → exit 0 (282 tests) · 2026-12-03 · sha 0142adf

- [x] T-21 Non-interactive mode (RF-23) · P0 · dep: T-19
  - `--answers <file>`, `--runtime <id>`; no TTY and no answers → code 2 with the list of what is missing.
  - Done when: golden files identical between interactive mode and the equivalent `--answers`.
  - Evidence: `npm run lint && npm run typecheck && npm test` → exit 0 (282 tests) · 2026-12-03 · sha 0142adf

- [x] T-22 `forja`, `forja init` and `forja adopt` commands end to end (RF-01, RF-02, RF-06) · P0 · dep: T-17, T-19, T-20, T-21
  - `npx @liwen-ai/forja` decides init/adopt and confirms it; both end by running `doctor`.
  - Done when: init in `empty/` and adopt in `with-claude-md/` end with a green `doctor`; aborting at approval leaves the repo intact.
  - Evidence: `npm run lint && npm run typecheck && npm test` → exit 0 (282 tests) · 2026-12-03 · sha 0142adf

## H5 · Doctor

- [x] T-23 `doctor` framework + DOC-01, DOC-02, DOC-09 (RF-10) · P0 · dep: T-03, T-11
  - Output grouped with file and line, `--json`, exit codes.
  - Done when: one red fixture per check and a green `healthy-framework/`.
  - Evidence: `npm run lint && npm run typecheck && npm test` → exit 0 (303 tests; one red fixture per DOC-XX, healthy framework green, 5,000 files < 2 s) · 2026-12-03 · sha 834ea0e

- [x] T-24 Traceability checks: DOC-03, DOC-04, DOC-06, DOC-11 (RF-10, §6.2, §6.3) · P0 · dep: T-23
  - Parser for RF/RNF/T/FEAT/CA IDs, evidence and release verdict in Markdown.
  - Done when: one red fixture per check; no false positives in `healthy-framework/`.
  - Evidence: `npm run lint && npm run typecheck && npm test` → exit 0 (303 tests; one red fixture per DOC-XX, healthy framework green, 5,000 files < 2 s) · 2026-12-03 · sha 834ea0e

- [x] T-25 Configuration checks: DOC-05, DOC-07, DOC-08, DOC-10, DOC-12, DOC-13 (RF-10, RNF-05) · P0 · dep: T-14, T-23
  - DOC-08 compares `.claude/` and the ● block of `CLAUDE.md` with what `forja.json` would generate.
  - Done when: one red fixture per check; `doctor` < 2 s on a synthetic 5,000-file repo.
  - Evidence: `npm run lint && npm run typecheck && npm test` → exit 0 (303 tests; one red fixture per DOC-XX, healthy framework green, 5,000 files < 2 s) · 2026-12-03 · sha 834ea0e

## H6 · Validation

- [x] T-26 Fixtures, golden files and invariants (RNF-01, RNF-02, RNF-04, RNF-13) · P0 · dep: T-22, T-25
  - Full SPEC §11 suite; coverage ≥ 90 % in merge, doctor and adapter.
  - Done when: `npm test` green in CI on all 3 OSes with a coverage report.
  - Evidence: `npm run coverage` → exit 0 (330 tests; merge 98 %, doctor 96 %, adapters 96 %; 31 golden) · 2026-12-03 · sha 14854a1

- [x] T-27 `/forja` skill for Claude Code (RF-04) · P1 · dep: T-21
  - Conversational interview inside Claude Code that produces `answers.json` and calls `forja adopt --answers`.
  - Done when: a test session produces the same result as the CLI wizard with equivalent answers.
  - Evidence: `claude -p '/forja adopt …'` → exit 0; the skill's answers replayed with the CLI → `diff -r` identical (docs/research/flow-test.md) · 2026-12-03 · sha 7d7e703

- [x] T-28 Test of the installed flow: prompt → spec → gates (RF-26, RF-27) · P0 · dep: T-22
  - In a generated repo, write a change prompt without a command: it must be classified, produce `FEAT-NNNN/SPEC.md` with RF and CA, and stop at Gate 1. With a secret planted in the diff, Gate 2 must be red. A specialist subagent trying to write outside its patterns must be blocked.
  - Done when: `docs/research/flow-test.md` with a summarized transcript and the resulting files of the 3 cases.
  - Evidence: `claude -p` × 4 → exit 0 · 3 cases green (docs/research/flow-test.md) · 2026-12-03 · sha 14854a1

- [x] T-29 Acceptance: `adopt` on a copy of the reference project (OBJ-1) · P0 · dep: T-26, T-28
  - Done when: `doctor` green; no existing file altered outside marked blocks (diff reviewed); Claude Code loads subagents and commands.
  - Evidence: `forja doctor` on the adopted reference project copy → exit 0 (green, 27 warnings); `claude -p` loads 7 subagents, 8 skills and 3 MCP (docs/research/reference-acceptance.md) · 2026-12-03 · sha 9d2c550

- [x] T-30 User documentation and release preparation (OBJ-2) · P1 · dep: T-29
  - README with installation, typical use (`npx @liwen-ai/forja`), a flow example and the manual alternative to optional tools; package ready for `npm publish`. **Publishing is done by a person.**
  - Done when: `npm pack` produces a package that works with `npx` from a clean directory.
  - Evidence: `npm pack` + `npm install -g --prefix <tmp>` + `forja adopt`/`forja doctor` in a clean directory → exit 0 (green) · 2026-12-03 · sha 6698e98
  - Package `@liwen-ai/forja` 0.1.0 (MIT), command `forja`; `npx @liwen-ai/forja` verified with the tarball. Pending for the person: `npm publish`.

## MVP-2 · OpenCode and Codex

- [ ] T-31 OpenCode adapter: `opencode.json` and `.opencode/` from `forja.json` (RF-09) · P0 · dep: T-30
  - Agents, commands and skills with the per-role permissions from `forja.json`; Q-00 enables OpenCode; DOC-08 compares `.opencode/`.
  - Done when: `forja adopt --runtime opencode` on a copy of the reference project generates a framework equivalent to its own and `doctor` is green.

- [ ] T-32 Codex adapter: `AGENTS.md`-based framework with the same specs, gates and evidence (RF-17) · P2 · dep: T-31
  - Q-00 enables Codex; per-role permissions and security check equivalent to Claude Code's where Codex allows it; DOC-08 compares its derived files.
  - Done when: `forja adopt --runtime codex` on a copy of the test game generates a framework that Codex loads and `doctor` is green.

- [ ] T-33 English translation of the CLI, generated framework, tests and docs · P1 · dep: T-30
  - Every user-facing string, template, test and document in English; `doctor` still accepts the Spanish evidence/verdict tokens of frameworks adopted earlier.
  - Done when: no Spanish left in tracked files (dictionary scan) and `npm run lint && npm run typecheck && npm test` green.

---

## Evidence log

| Task | Command | Exit | Date | SHA |
| ----- | ------- | ---- | ----- | --- |
| —     | —       | —    | —     | —   |
| T-02 | CI run 47036187543, 3 OS × Node 20/22 | 0 | 2026-12-02 | d4000bd |
| T-05…T-09 | `npm run lint && npm run typecheck && npm test` (105 tests) | 0 | 2026-12-02 | 44ef8fa |
| T-10, T-11 | `npm run lint && npm run typecheck && npm test` (147 tests) | 0 | 2026-12-02 | 77f102e |
| T-12 | human review of the core content | — | 2026-12-02 | 6f9180c |
| T-14, T-15 | `npm run lint && npm run typecheck && npm test` (257 tests) | 0 | 2026-12-02 | c447c1c |
| T-16, T-17 | `npm run lint && npm run typecheck && npm test` (269 tests) | 0 | 2026-12-02 | 4e1390e |
| T-18..T-22 | `npm run lint && npm run typecheck && npm test` (282 tests) + real adopt with the built CLI on a clone | 0 | 2026-12-03 | 0142adf |
| T-23..T-25 | `npm run lint && npm run typecheck && npm test` (303 tests) | 0 | 2026-12-03 | 834ea0e |
| T-13, T-26, T-28 | `npm run coverage` + `claude -p` (flow-test.md) | 0 | 2026-12-03 | 14854a1 |
| T-29 | `forja doctor` on the reference project copy + `claude -p` | 0 | 2026-12-03 | 9d2c550 |
| T-30 | `npm pack` + isolated install + `forja doctor` | 0 | 2026-12-03 | 6698e98 |
| T-27 | `claude -p /forja` + `diff -r` against the CLI | 0 | 2026-12-03 | 7d7e703 |
