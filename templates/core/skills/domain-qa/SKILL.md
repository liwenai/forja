---
name: {{yaml qa.id}}
description: {{yaml qa.description}}
---
# Checklist de QA — {{project.domain}}

Revisa; no edites archivos. Cita `archivo:línea` en cada punto.

## Checklist del dominio

{{#if qa.items}}
{{#each qa.items}}
- {{.}}
{{/each}}
{{else}}
- [ ] <Completar: comportamiento crítico que siempre debe verificarse.>
- [ ] <Completar: caso límite habitual del dominio.>
{{/if}}

## Siempre

- Pruebas que ejercitan la lógica real, no aserciones triviales ni mocks que eviten el código.
- Sin secretos ni datos personales en código, tests o fixtures.
{{#each criticalRules}}
- Regla crítica: {{.}}
{{/each}}

## Severidad

- **Bloqueante:** rompe un requisito o criterio, o una prueba oculta el fallo.
- **Mayor:** caso límite probable sin cubrir.
- **Menor:** mantenibilidad o estilo.
