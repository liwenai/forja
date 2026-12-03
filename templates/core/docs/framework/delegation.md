# Contrato de delegación

<!-- forja:core id=delegacion version={{framework.version}} -->
Solo el orquestador delega. Cada solicitud a un subagente incluye:

1. **Objetivo** en una frase.
2. **IDs** de tarea y requisito (`T-NN`, `FT-NN`, `RF-NN`, `CA-NN`).
3. **Archivos permitidos** (lectura y, si aplica, escritura).
4. **Restricciones**: qué no tocar, qué no ejecutar.
5. **Criterio de aceptación** y **forma de verificar**.
6. **Formato de respuesta**.

Adjunta solo el contexto relevante. Ejemplo:

```text
qa-reviewer: revisa FT-02 / CA-01 y CA-02 de FEAT-0003.
Alcance: src/cart.ts y test/cart.test.ts.
No edites ni ejecutes comandos.
Devuelve veredicto, hallazgos (severidad, archivo:línea, impacto,
recomendación), casos no verificables y pruebas ejecutadas.
```

## Reglas

- Un solo escritor por archivo. Paraleliza análisis independientes, nunca escrituras sobre el mismo archivo.
- Secuencia: implementación → revisión del diff estable → corrección → nueva validación. QA no revisa mientras el archivo sigue cambiando.
- Un reporte de subagente no prueba que la tarea terminó: el orquestador ejecuta la Puerta 2 por sí mismo.
- No des por terminada la tarea principal con reportes pendientes.
{{#if runtime.claude}}

## Claude Code

- Los subagentes viven en `.claude/agents/`. Invócalos por nombre; cada uno tiene su propio contexto y solo las herramientas de su archivo.
- Ningún subagente tiene la herramienta `Agent`: no pueden lanzar otros subagentes.
- El hook `forja-guard` bloquea escrituras fuera de los archivos permitidos a cada rol (`forja.json`).
- Un subagente en segundo plano no ha terminado hasta que su resultado llega y se revisa.
{{/if}}
{{#if runtime.opencode}}

## OpenCode

- El tool `subagent` inicia al hijo en segundo plano y devuelve un `sessionID`; no es el resultado. Registra ID, tarea, alcance y estado.
- Para un seguimiento usa el mismo `sessionID`. Escape en el padre no detiene a los hijos.
{{/if}}
<!-- /forja:core -->
