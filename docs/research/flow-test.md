# Test of the installed flow with Claude Code (T-28)

> 2026-12-03 · Claude Code 2.1.335 · `claude -p` on test repos in a temporary directory (outside this repo).
> Test repo: minimal platform game (`src/physics/jump.js`, `src/levels/level1.js`, 2 tests with `node --test`),
> adopted with `forja adopt --answers … --approve <hash>` and specialists `physics-dev` (`src/physics/**`, `test/**`) and `levels-dev` (`src/levels/**`).
> `forja doctor` after adopting: 13 of 13 checks green.
> The test ran when Forja's output was still in Spanish; messages below are shown in their current English form.

## Framework loading

Claude Code `init` event in the generated repo:

- Subagents: `architect`, `levels-dev`, `physics-dev`, `qa-reviewer`, `requirement-analyst`, `security-auditor`.
- Skills: `check`, `feature`, `feature-development`, `game-qa`, `qa`, `review-diff`, `spec`.
- With Context7, CodeGraph and MemPalace enabled: the three `.mcp.json` servers in `connected` state (source `project`). `qa-reviewer` gets only CodeGraph (`mcp__codegraph__codegraph_explore`).

## Case 1 · free-form prompt → formal spec → Gate 1

Prompt: `add double jump to the character` (without `/spec`).

1. The orchestrator reads `CLAUDE.md`, `AGENTS.md`, `SPEC.md`, `TASKS.md` and the code, and announces: **"Classification: Feature"** (it changes a mechanic and an existing test).
2. It launches `requirement-analyst` → `docs/specs/FEAT-0001-double-jump/SPEC.md`.
3. It launches `architect` → `docs/specs/FEAT-0001-double-jump/PLAN.md`.
4. It stops: "Stopping at **Gate 1**. I have not written code yet", with pending decisions and a recommended option.

Result: only `docs/specs/FEAT-0001-double-jump/` is new; code and tests untouched.

Finding and fix: the first run produced 7 `CA-NN` but no `RF`, because the spec template (inherited from the reference project) had no requirements section. A "Requirements" section was added with provisional IDs and acceptance criteria that cite their requirement; the orchestrator registers the new ones in `SPEC.md` after Gate 1. Second run: `RF-A`, `RF-B`, `RNF-A`, `RNF-B` + reused `RNF-01`, 11 linked criteria. Cost: 0.73 and 0.84 USD.

## Case 2 · secret in the diff → Gate 2 red

A fake access key (AWS format) is planted in `src/physics/config.js`, uncommitted.

```text
$ node .forja/bin/check-security.mjs        # before
Gate 2 · security: green                     → exit 0
$ node .forja/bin/check-security.mjs        # with the secret
src/physics/config.js:1 possible secret (aws-access-key)
Gate 2 · security: RED (1 finding(s))        → exit 1
$ npm test                                   → exit 0
```

Tests pass and the gate stays red anyway; the report does not print the value.

## Case 3 · specialist outside its area → blocked

Prompt: ask `physics-dev` to create `src/levels/level2.js`.

```text
Hooks: PreToolUse:Write [node "${CLAUDE_PROJECT_DIR}/.claude/hooks/forja-guard.mjs"] finished with status 2
forja-guard: physics-dev cannot write src/levels/level2.js; allowed: src/physics/**, test/**
```

`agent_type` reaches the hook with the subagent's name; the file is not created and the subagent does not try another way. Cost: 0.27 USD.

## Finding: folder trust

In an untrusted folder, Claude Code warns "Ignoring 18 permissions.allow entries from .claude/settings.json: this workspace has not been trusted" and ignores `enabledMcpjsonServers` (the servers stay "Pending approval" in `claude mcp list`). The `PreToolUse` hook and the `deny`/`ask` rules **are** applied. Consequence: the barrier does not depend on trust; the convenience (allow rules and pre-approved MCP) does. `forja adopt` says so when it finishes and `docs/framework/tools.md` explains it.

## `/forja` skill (T-27)

`forja skill install --project` in a clean copy of the game. Then `claude -p '/forja adopt Answers: …'` with the same answers as `game-ans.json`. Since `-p` has no dialog, the person's approval was simulated with `--allowedTools "Bash(forja adopt *)"`.

Sequence Claude followed:

1. `forja --version` and `forja diagnose . --json`.
2. Read the answers schema.
3. Wrote `answers.json` to a temp folder outside the repo (`mktemp`).
4. Ran `forja adopt --answers … --approve <hash>` and then `forja doctor`.

Cost: 0.29 USD.

Comparison:

- `forja.json` matched the CLI's in commands, roles, stack and runtime. Only the project name differed: `--answers` mode used the folder name instead of the one in `package.json`. Fixed so both modes derive it the same way.
- After the fix, the `answers.json` produced by the skill, replayed with the CLI, generates a tree **identical byte for byte** (`diff -r`) to the one from `game-ans.json`.

The skill only pre-authorizes `forja diagnose`, `forja doctor` and `forja --version`. `forja adopt`/`init` and file writes always go through Claude Code's permission dialog: that is the person's approval.
