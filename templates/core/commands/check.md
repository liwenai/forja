---
id: check
description: Checks a file against specific criteria, without modifying anything.
agent: qa-reviewer
argument-hint: <file> <criteria>
---
Check against specific criteria: $ARGUMENTS

The first item is the file; the rest are the criteria. For each criterion state met / not met / not verifiable, with `file:line` as evidence, and quote the text from `SPEC.md`, `TASKS.md` or the feature spec it comes from. If a criterion is ambiguous, say so instead of reading it in the code's favor. Do not edit files or run commands.
