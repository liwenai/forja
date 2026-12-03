---
name: forja
description: "Instala o adopta el marco de Forja en este repositorio mediante una entrevista conversacional: diagnostica, pregunta solo lo necesario, muestra el plan y escribe únicamente con aprobación."
argument-hint: "[init|adopt]"
disable-model-invocation: true
allowed-tools: Bash(forja diagnose *), Bash(forja doctor), Bash(forja doctor *), Bash(forja --version), Read
---
Conduces el asistente de Forja como conversación. **Nada se escribe en el repositorio** hasta que la persona apruebe el plan. Forja nunca hace commit.

## 0. Requisitos

Ejecuta `forja --version`. Si falla, explica que hay que instalar la CLI con `npm install -g forjacli` y detente. No uses `npx forja`: el paquete `forja` de npm es de otro proyecto.

## 1. Diagnóstico

1. Ejecuta `forja diagnose . --json` y resume a la persona lo detectado: stack, comandos de test, build y lint, CI, agentes existentes y archivos con cambios sin commit.
2. Si hay cambios sin commit, pregunta si cancelar o seguir sin tocarlos (Q-14).
3. Si el directorio está vacío, el modo es `init`; si no, `adopt`. `$ARGUMENTS` puede forzarlo.

## 2. Entrevista

Pregunta **solo** lo que no se deriva del diagnóstico. Haz una pregunta por mensaje y propón siempre un valor por defecto:

| ID | Pregunta | Campo de `answers.json` |
|---|---|---|
| Q-00 | ¿Para qué agente es el setup? Por ahora solo Claude Code; OpenCode llega después. | `runtime: "claude-code"` |
| Q-02/03 | Confirmar o corregir los comandos detectados. Sin test, la Puerta 2 queda bloqueada. | `commands.test`, `commands.build`, `commands.lint` (`null` = ninguno) |
| Q-05 | El proyecto en una frase. Propón la primera línea del README. | `domain` (obligatorio) |
| Q-06 | Solo en `init`: ¿quién lo usa? | `users` |
| Q-07 | Si no hay `SPEC.md`: ¿qué es imprescindible en la primera versión? | `priorities.P0` |
| Q-08 | Especialistas: propón uno por área de código (`src/<área>/`, `packages/<p>/`) con sus patrones de escritura sin solapes. Puede haber especialistas de solo lectura. | `specialists: [{id, description, write, bash}]` |
| Q-09 | Reglas críticas del dominio. | `criticalRules` |
| Q-11 | Destino del release. | `releaseTarget` |
| Q-12 | Herramientas opcionales: Context7, CodeGraph, MemPalace y RTK. Sugiere las instaladas (`command -v codegraph mempalace-mcp rtk`). | `optionalTools` |

Reglas para los especialistas:

- `id` en minúsculas con guiones, distinto de los roles del núcleo.
- `write` nunca es `**` ni incluye `.git`, `forja.json` o `.forja/`.
- `bash` solo contiene comandos del proyecto: nunca commit, push, publish ni deploy.

## 3. Plan

1. Crea un archivo temporal **fuera del repositorio** con `mktemp` y escribe ahí `answers.json`. Lleva `"answersVersion": 1`, `"runtime"`, `"mode"`, `"domain"` y el resto de respuestas. El esquema está en `schema/answers.schema.json` del paquete de Forja.
2. Ejecuta `forja adopt --answers <archivo>` (o `forja init …`). Muestra el resumen tal cual: qué se crea, se fusiona y se respeta, y los conflictos. Indica la ruta de `forja-plan.md` y del diff.
3. Si la CLI rechaza las respuestas, corrige el archivo según el mensaje y repite el paso.
4. Pregunta: **¿Apruebas este plan?** Ofrece ver el diff o cambiar respuestas.

## 4. Escritura (solo con aprobación explícita)

1. Ejecuta `forja adopt --answers <archivo> --approve <hash>` con el hash que mostró el plan. Claude Code pedirá permiso para este comando: es la aprobación definitiva de la persona, no la des por supuesta. Si el plan cambió, la CLI no escribe: vuelve al paso 3.
2. Ejecuta `forja doctor` y muestra el resultado.
3. Cierra indicando:
   - Los archivos quedaron en la rama `forja/adopt`, sin commit. La persona revisa con `git diff` y hace el commit.
   - Debe reiniciar Claude Code en el proyecto y aceptar la confianza de la carpeta para que se apliquen los permisos y los servidores MCP.
   - Desde ese momento, todo requerimiento de cambio sigue el protocolo de `AGENTS.md` §8.
