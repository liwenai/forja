# SPEC — {{project.name}}

> Borrador generado por Forja {{framework.version}} el {{today}}. Los huecos marcados con **[PREGUNTA]** necesitan una decisión antes de planificar features.

## 1. Visión

{{project.domain}}

## 2. Usuarios

{{#if users}}
{{#each users}}
- {{.}}
{{/each}}
{{else}}
- **[PREGUNTA]** ¿Quién usa el producto y qué necesita?
{{/if}}

## 3. Prioridades

| Prioridad | Alcance |
|---|---|
| P0 | {{#if priorities.P0}}{{#each priorities.P0}}{{.}}{{#unless @last}}; {{/unless}}{{/each}}{{else}}**[PREGUNTA]** Imprescindible para la primera versión{{/if}} |
| P1 | {{#if priorities.P1}}{{#each priorities.P1}}{{.}}{{#unless @last}}; {{/unless}}{{/each}}{{else}}**[PREGUNTA]**{{/if}} |
| P2 | {{#if priorities.P2}}{{#each priorities.P2}}{{.}}{{#unless @last}}; {{/unless}}{{/each}}{{else}}—{{/if}} |
| P3 | {{#if priorities.P3}}{{#each priorities.P3}}{{.}}{{#unless @last}}; {{/unless}}{{/each}}{{else}}—{{/if}} |

## 4. Requisitos funcionales

| ID | Requisito | Prioridad | Criterio de aceptación |
|---|---|---|---|
| RF-01 | **[PREGUNTA]** | P0 | |

## 5. Requisitos no funcionales

| ID | Requisito | Prioridad |
|---|---|---|
{{#each criticalRules}}
| RNF-{{@number}} | {{.}} | P0 |
{{/each}}
| RNF-90 | Sin secretos en el repositorio; credenciales por variables de entorno | P0 |

## 6. Arquitectura

{{#if stack.summary}}
- Stack: {{stack.summary}}
{{/if}}
- **[PREGUNTA]** Componentes principales y cómo se comunican.

## 7. Fuera de alcance

- **[PREGUNTA]**
