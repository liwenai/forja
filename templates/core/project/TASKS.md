# TASKS — {{project.name}}

> Product backlog. Format: `- [ ] T-NN Title (RF-NN) · Pn · dep: T-NN`. A task is marked `[x]` only with evidence (`AGENTS.md` §9).

## Backlog

{{#if diagnosis}}
{{#if diagnosis.sha}}
- [x] T-00 Initial diagnosis with Forja · P0 · dep: —
  - Evidence: `forja adopt` → exit 0 · diagnosis {{diagnosis.hash}} · {{today}} · sha {{diagnosis.sha}}
{{else}}
- [ ] T-00 Initial diagnosis with Forja · P0 · dep: —
  - Diagnosis {{diagnosis.hash}} from {{today}}; closed with evidence after the first commit.
{{/if}}
{{/if}}
- [ ] T-01 Fill in the **[QUESTION]** gaps in `SPEC.md` · P0 · dep: —

## Releases

| Date | SHA | Verdict | Auditor session |
|---|---|---|---|
