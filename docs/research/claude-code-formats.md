# Claude Code formats (T-00)

> Consulted: 2026-12-02 · Docs referencing up to ~v2.1.335. Check the installed version for fields marked "Requires vX".
> Sources: https://code.claude.com/docs/en/sub-agents · /hooks · /settings · /permissions · /skills · /memory

## 1. Subagents — `.claude/agents/<name>.md`

```markdown
---

name: qa-reviewer
description: Reviews the stable diff against the domain checklist. Use at Gate 3.
tools: Read, Glob, Grep, Bash
model: inherit
hooks:
PreToolUse: - matcher: "Edit|Write"
hooks: - type: command
command: "node ${CLAUDE_PROJECT_DIR}/.claude/hooks/forja-guard.mjs"
---

Role instructions…
```

- Required: `name`, `description`. Unknown fields are silently ignored (→ `doctor` must validate them).
- Other useful fields: `disallowedTools`, `permissionMode`, `maxTurns`, `skills`, `mcpServers`, `hooks`, `isolation: worktree`, `color`.
- Omitted `tools` = inherits everything. **Always declare it.**
- **Subagents can launch subagents** (up to 3 levels). To prevent it: leave `Agent` out of `tools` or put it in `disallowedTools`.
- Frontmatter hooks: active only while that subagent runs; they require workspace trust.

## 2. Commands and skills

- "Custom commands have been merged into skills." `.claude/commands/<n>.md` still works.
- **Decision:** generate `/spec`, `/feature`, `/qa`, `/check`, `/review-diff`, `/docs` as invocable skills: `.claude/skills/<n>/SKILL.md`.
- Fields: `name`, `description`, `when_to_use`, `argument-hint`, `arguments`, `disable-model-invocation`, `user-invocable`, `allowed-tools`, `disallowed-tools`, `model`, `context: fork`, `agent`, `hooks`, `paths`.
- Arguments: `$ARGUMENTS`, `$0…$N`, `$name`.
- The first line must be `---`; if the YAML fails, the skill loads without fields (→ `doctor` validates it).

## 3. Permissions — `.claude/settings.json`

```json
{
  "permissions": {
    "allow": ["Bash(npm test)", "Bash(npm run build)"],
    "deny": [
      "Bash(git commit *)",
      "Bash(git push *)",
      "Read(./.env)",
      "Read(./.env.*)"
    ]
  }
}
```

- Order: deny → ask → allow; first match wins. An allow does not override a deny.
- `Bash(x)` is exact; `Bash(x *)` = `Bash(x:*)`. Compound commands are split and each part must be allowed.
- **Limit:** `Bash(git push *)` does not match `git -C . push`. Bash deny rules are not a hard barrier → the hook also inspects Bash.
- Gitignore-style paths: `/path` = relative to the project root; `path` = relative to the current directory; `Edit(**/src/**)` at any depth.
- `Write` is controlled with `Edit(...)` rules.
- `defaultMode` `auto`/`bypassPermissions` do not apply from project settings.
- `settings.json` permissions are **session-wide**, not per subagent. Per-role rules go in the subagent's `tools` + the hook.

## 4. Hooks

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Edit|Write|NotebookEdit|Bash",
        "hooks": [
          {
            "type": "command",
            "command": "node ${CLAUDE_PROJECT_DIR}/.claude/hooks/forja-guard.mjs"
          }
        ]
      }
    ]
  }
}
```

- Input on stdin (JSON): `session_id`, `cwd`, `hook_event_name`, `tool_name`, `tool_input`, `tool_use_id`, and **`agent_id` / `agent_type`** when running inside a subagent (`agent_type` = the subagent's `name`).
- Block: `exit 2` with the reason on stderr, **or** `exit 0` with
  `{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"…"}}`. Not both.
- `if` field with permission-rule syntax to filter.

## 5. CLAUDE.md

- `@path` imports files (relative to the importing file, max. 4 hops).
- Claude Code reads `AGENTS.md` natively (v2.1.277+) only if there is no `CLAUDE.md`. Recommended pattern: `CLAUDE.md` with `@AGENTS.md` on the first line.

## Impact on the SPEC

| SPEC v0.3 said | Reality | Change |
| --- | --- | --- |
| A subagent cannot launch subagents → orchestrator = main session | They can (3 levels) | The orchestrator is still the main session, for another reason: gates 1 and 5 need the person in the conversation. Every generated subagent has no `Agent` in `tools` |
| Commands in `.claude/commands/` | Merged into skills | Generate as `.claude/skills/<n>/SKILL.md` |
| Hook cannot know which subagent writes | `agent_type` in the input | `forja-guard.mjs` applies per-role patterns with `agent_type`; no `agent_type` = orchestrator |
| Commit/push deny in settings is enough | Bypassed with `git -C . push` | The guard also inspects `Bash` and blocks commit/push/deploy in any form |
| — | Unknown fields and broken YAML are silently ignored | `doctor` validates subagent and skill frontmatter (DOC-13) |
