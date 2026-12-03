---
id: qa
description: Read-only review of files or changes against the criteria and the domain checklist.
agent: qa-reviewer
argument-hint: <files or FEAT-NNNN>
---
Review in read-only mode: $ARGUMENTS

Compare against the acceptance criteria of the matching feature or task and against the domain checklist. Deliver a verdict, findings by severity with `file:line` and impact, cases that cannot be verified without running tests, and missing evidence. Do not edit files or run commands.
