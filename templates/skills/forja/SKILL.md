---
name: forja
description: "Installs or adopts the Forja framework in this repository through a conversational interview: diagnoses, asks only what is needed, shows the plan and writes only with approval."
argument-hint: "[init|adopt]"
disable-model-invocation: true
allowed-tools: Bash(forja diagnose *), Bash(forja doctor), Bash(forja doctor *), Bash(forja --version), Read
---
You run the Forja wizard as a conversation. **Nothing is written to the repository** until the person approves the plan. Forja never commits.

## 0. Requirements

Run `forja --version`. If it fails, explain that the CLI must be installed with `npm install -g @liwen-ai/forja` and stop. Do not use `npx forja`: the `forja` package on npm belongs to a different project.

## 1. Diagnosis

1. Run `forja diagnose . --json` and summarize what was detected for the person: stack, test, build and lint commands, CI, existing agents and files with uncommitted changes.
2. If there are uncommitted changes, ask whether to cancel or continue without touching them (Q-14).
3. If the directory is empty, the mode is `init`; otherwise `adopt`. `$ARGUMENTS` can force it.

## 2. Interview

Ask **only** what cannot be derived from the diagnosis. Ask one question per message and always propose a default:

| ID | Question | `answers.json` field |
|---|---|---|
| Q-00 | Which agent is the setup for? Only Claude Code for now; OpenCode and Codex come later. | `runtime: "claude-code"` |
| Q-02/03 | Confirm or correct the detected commands. Without a test command, Gate 2 stays blocked. | `commands.test`, `commands.build`, `commands.lint` (`null` = none) |
| Q-05 | The project in one sentence. Propose the first line of the README. | `domain` (required) |
| Q-06 | Only for `init`: who uses it? | `users` |
| Q-07 | If there is no `SPEC.md`: what is essential in the first version? | `priorities.P0` |
| Q-08 | Specialists: propose one per code area (`src/<area>/`, `packages/<p>/`) with non-overlapping write patterns. Read-only specialists are allowed. | `specialists: [{id, description, write, bash}]` |
| Q-09 | Critical domain rules. | `criticalRules` |
| Q-11 | Release target. | `releaseTarget` |
| Q-12 | Optional tools: Context7, CodeGraph, MemPalace and RTK. Suggest the installed ones (`command -v codegraph mempalace-mcp rtk`). | `optionalTools` |

Rules for specialists:

- `id` in lowercase with hyphens, different from the core roles.
- `write` is never `**` and never includes `.git`, `forja.json` or `.forja/`.
- `bash` contains only project commands: never commit, push, publish or deploy.

## 3. Plan

1. Create a temporary file **outside the repository** with `mktemp` and write `answers.json` there. It has `"answersVersion": 1`, `"runtime"`, `"mode"`, `"domain"` and the rest of the answers. The schema is `schema/answers.schema.json` in the Forja package.
2. Run `forja adopt --answers <file>` (or `forja init …`). Show the summary as is: what is created, merged and kept, and the conflicts. Give the path of `forja-plan.md` and of the diff.
3. If the CLI rejects the answers, fix the file according to the message and repeat the step.
4. Ask: **Do you approve this plan?** Offer to show the diff or change answers.

## 4. Writing (only with explicit approval)

1. Run `forja adopt --answers <file> --approve <hash>` with the hash the plan showed. Claude Code will ask for permission for this command: that is the person's final approval, never assume it. If the plan changed, the CLI does not write: go back to step 3.
2. Run `forja doctor` and show the result.
3. Close by stating:
   - The files are on the `forja/adopt` branch, uncommitted. The person reviews with `git diff` and makes the commit.
   - They must restart Claude Code in the project and trust the folder so the permissions and MCP servers apply.
   - From then on, every change request follows the protocol in `AGENTS.md` §8.
