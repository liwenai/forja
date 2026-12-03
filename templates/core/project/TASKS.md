# TASKS — {{project.name}}

> Backlog del producto. Formato: `- [ ] T-NN Título (RF-NN) · Pn · dep: T-NN`. Una tarea se marca `[x]` solo con evidencia (`AGENTS.md` §9).

## Backlog

{{#if diagnostico}}
- [x] T-00 Diagnóstico inicial con Forja · P0 · dep: —
  - Evidencia: `forja adopt` diagnóstico {{diagnostico.hash}} · {{today}}{{#if diagnostico.sha}} · sha {{diagnostico.sha}}{{/if}}
{{/if}}
- [ ] T-01 Completar los huecos **[PREGUNTA]** de `SPEC.md` · P0 · dep: —

## Releases

| Fecha | SHA | Veredicto | Sesión del auditor |
|---|---|---|---|
