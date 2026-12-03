---
id: review-diff
description: Reviews the repository's current changes without modifying anything.
agent: qa-reviewer
---
Review only the following changes and report findings with file and line. Do not edit files, run commands or propose commits.

Tree status:

!`git status --short`

Diff of tracked files:

!`git diff`

If the diff is empty, review the untracked files from the status and say so explicitly.
