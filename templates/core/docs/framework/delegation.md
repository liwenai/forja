# Delegation contract

<!-- forja:core id=delegation version={{framework.version}} -->
Only the orchestrator delegates. Every request to a subagent includes:

1. **Goal** in one sentence.
2. **IDs** of the task and requirement (`T-NN`, `FT-NN`, `RF-NN`, `CA-NN`).
3. **Allowed files** (read and, if applicable, write).
4. **Constraints**: what not to touch, what not to run.
5. **Acceptance criterion** and **how to verify**.
6. **Response format**.

Attach only the relevant context. Example:

```text
qa-reviewer: review FT-02 / CA-01 and CA-02 of FEAT-0003.
Scope: src/cart.ts and test/cart.test.ts.
Do not edit or run commands.
Return a verdict, findings (severity, file:line, impact,
recommendation), cases that cannot be verified and tests run.
```

## Rules

- One writer per file. Parallelize independent analysis, never writes to the same file.
- Sequence: implementation → review of the stable diff → fix → new validation. QA does not review while the file is still changing.
- A subagent report does not prove the task is done: the orchestrator runs Gate 2 itself.
- Do not close the main task while reports are pending.
{{#if runtime.claude}}

## Claude Code

- Subagents live in `.claude/agents/`. Invoke them by name; each has its own context and only the tools in its file.
- No subagent has the `Agent` tool: they cannot launch other subagents.
- The `forja-guard` hook blocks writes outside the files each role is allowed (`forja.json`).
- A background subagent is not done until its result arrives and has been reviewed.
{{/if}}
{{#if runtime.opencode}}

## OpenCode

- The `subagent` tool starts the child in the background and returns a `sessionID`; that is not the result. Record the ID, task, scope and status.
- For a follow-up use the same `sessionID`. Escape in the parent does not stop the children.
{{/if}}
<!-- /forja:core -->
