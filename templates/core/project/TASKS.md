# TASKS — {{project.name}}

> Backlog del producto. Formato: `- [ ] T-NN Título (RF-NN) · Pn · dep: T-NN`. Una tarea se marca `[x]` solo con evidencia (`AGENTS.md` §9).

## Backlog

{{#if diagnostico}}
{{#if diagnostico.sha}}
- [x] T-00 Diagnóstico inicial con Forja · P0 · dep: —
  - Evidencia: `forja adopt` → exit 0 · diagnóstico {{diagnostico.hash}} · {{today}} · sha {{diagnostico.sha}}
{{else}}
- [ ] T-00 Diagnóstico inicial con Forja · P0 · dep: —
  - Diagnóstico {{diagnostico.hash}} del {{today}}; se cierra con evidencia tras el primer commit.
{{/if}}
{{/if}}
- [ ] T-01 Completar los huecos **[PREGUNTA]** de `SPEC.md` · P0 · dep: —

## Releases

| Fecha | SHA | Veredicto | Sesión del auditor |
|---|---|---|---|
