# Acceptance: `forja adopt` on a copy of the reference project (T-29)

> 2026-12-03 · Clone of the reference project (a 2D platform game built with OpenCode) in a temporary directory. The original was not touched (`git status` empty before and after).
> Answers: the project's 3 specialists with the same write areas (`physics-dev`, `level-designer`, read-only `game-designer`), its critical rules (no network, original art), `game-qa` checklist, `github-pages` release and Context7, CodeGraph, MemPalace and RTK.
> The test ran when Forja's output was still in Spanish; output below is shown in its current English form.

## Plan and write

```text
Summary: 28 create · 2 merge · 2 keep · Conflicts: none
AGENTS.md              merge   previous content kept in block forja:user id=legacy
docs/specs/README.md   merge   previous content kept in block forja:user id=legacy
SPEC.md, TASKS.md      keep    project content
Wrote 57 file(s) on branch forja/adopt. No commit.
```

`git diff --stat` on existing files: only `AGENTS.md` (+158) and `docs/specs/README.md` (+18), **insertions only**; the original content of both is intact inside the `legacy` block. `.opencode/`, `opencode.json`, `SPEC.md`, `TASKS.md`, `src/` and `tests/` unchanged.

## `forja doctor`

```text
! DOC-03  T-11 cites RF-19 / RF-20, defined in FEAT-0005 but not registered in SPEC.md
! DOC-04  T-00…T-10 and FT of FEAT-0001/0002 without evidence with sha (history before Forja)
✓ 11 of 13 checks without findings
Result: green (27 warning(s)) → exit 0
```

The warnings are real and useful: the project never registered RF-19/RF-20 in its root `SPEC.md`, and its historical evidence does not follow the §6.3 format.

## Claude Code

`init` event in the adopted copy: 7 subagents (`architect`, `game-designer`, `level-designer`, `physics-dev`, `qa-reviewer`, `requirement-analyst`, `security-auditor`), 8 skills (`check`, `docs`, `feature`, `feature-development`, `game-qa`, `qa`, `review-diff`, `spec`) and 3 project MCP servers `connected`.

## Changes to Forja that came out of this test

| Finding | Fix |
|---|---|
| The answers schema required at least one write pattern per specialist; `game-designer` is read-only | `write` can be empty; the subagent gets only `Read, Glob, Grep` and the template describes it as an analysis role |
| `doctor` only understood tasks in lists (`- [x] T-NN`); the project uses tables and ranges (`RF-01–05`) | Tasks in tables and ID ranges |
| The project's historical evidence showed up as an error | `.forja/baseline.json` records, at the first adoption, what was already closed: reported as a warning; anything closed later must be complete |
| RFs defined in a feature's spec and not in `SPEC.md` showed up as missing | Warning that says which feature defines it |
