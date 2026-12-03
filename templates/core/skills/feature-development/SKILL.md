---
name: feature-development
description: Turns a natural-language request into a spec, plan, tasks and verification before implementing. Use it for any new request or scope change; classifies Fast Track, Feature or Critical.
---
# Feature development

## When to use it

For a new request, a scope change or a feature that is not in `TASKS.md`, whether it arrives with `/spec` or as a free-form prompt. To work on a task that is already planned, use `/feature`.

## Classification

| Level | When | Artifacts | Approval |
|---|---|---|---|
| **Fast Track** | Copy, styles or a small fix that does not change behavior, data or contracts; at most 2 files | Task in `TASKS.md` with criterion, test and evidence | Gate 5 |
| **Feature** | New behavior, screen, endpoint or contract | `docs/specs/FEAT-NNNN-slug/{SPEC,PLAN,TASKS,VERIFICATION}.md` | Gates 1 and 5 |
| **Critical** | Architecture, security, dependencies, data, migrations or deployment | All of the above + risk analysis | Gates 1, 4 and 5 |

When in doubt, go up a level.

## Flow

Follow `AGENTS.md` §8. Templates in `assets/`:

```text
docs/specs/FEAT-NNNN-slug/
├── SPEC.md          ← assets/spec-template.md          (requirement-analyst)
├── PLAN.md          ← assets/plan-template.md          (architect)
├── TASKS.md         ← assets/tasks-template.md         (orchestrator)
└── VERIFICATION.md  ← assets/verification-template.md  (orchestrator)
```

Number `FEAT-NNNN` sequentially. The root `TASKS.md` is the product backlog; the feature's one holds the execution detail (`FT-NN`).

## Rules

- Verifiable acceptance criteria, not impressions. Each `CA-NN` with its planned test.
- Explicit questions and assumptions; do not invent requirements.
- No secrets, credentials or personal data in specs.
- Do not claim tests you did not run.
- A scope change during implementation goes back to the spec and the plan.
