---
id: feature
description: Plans, implements and validates a task already registered in TASKS.md.
agent: orchestrator
argument-hint: <T-NN or FEAT-NNNN/FT-NN>
---
Work on task $ARGUMENTS.

1. Read `SPEC.md`, `AGENTS.md`, `TASKS.md` and the feature folder if it exists; identify requirements, dependencies and the real state (`git status --short`). Do not overwrite the user's changes.
2. Propose a focused plan: files, edge cases, tests and risks. If it changes scope, dependencies or configuration, ask for approval and stop.
3. Implement in minimal changes or delegate to the specialist that owns the files. One writer per file.
4. Gate 2: run tests, build, `git diff --check` and `node .forja/bin/check-security.mjs` yourself. A subagent report is not evidence.
5. Gate 3: with a stable diff, delegate the review to `qa-reviewer` and wait for its report. If there are findings, fix them and validate again.
6. Mark the task only with real evidence and prepare the commit for Gate 5.
