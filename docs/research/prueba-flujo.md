# Prueba del flujo instalado con Claude Code (T-28)

> 2026-12-03 · Claude Code 2.1.335 · `claude -p` sobre repos de prueba en un directorio temporal (fuera de este repo).
> Repo de prueba: juego de plataformas mínimo (`src/physics/salto.js`, `src/levels/nivel1.js`, 2 tests con `node --test`),
> adoptado con `forja adopt --answers … --approve <hash>` y especialistas `physics-dev` (`src/physics/**`, `test/**`) y `levels-dev` (`src/levels/**`).
> `forja doctor` tras adoptar: 13 de 13 checks verdes.

## Carga del marco

Evento `init` de Claude Code en el repo generado:

- Subagentes: `architect`, `levels-dev`, `physics-dev`, `qa-reviewer`, `requirement-analyst`, `security-auditor`.
- Skills: `check`, `feature`, `feature-development`, `juego-qa`, `qa`, `review-diff`, `spec`.
- Con Context7, CodeGraph y MemPalace activos: los tres servidores de `.mcp.json` en estado `connected` (fuente `project`). `qa-reviewer` recibe solo CodeGraph (`mcp__codegraph__codegraph_explore`).

## Caso 1 · prompt libre → spec formal → Puerta 1

Prompt: `agrega doble salto al personaje` (sin `/spec`).

1. El orquestador lee `CLAUDE.md`, `AGENTS.md`, `SPEC.md`, `TASKS.md` y el código, y anuncia: **«Clasificación: Feature»** (cambia una mecánica y un test existente).
2. Lanza `requirement-analyst` → `docs/specs/FEAT-0001-doble-salto/SPEC.md`.
3. Lanza `architect` → `docs/specs/FEAT-0001-doble-salto/PLAN.md`.
4. Se detiene: «Paro en la **Puerta 1**. Todavía no he escrito código», con decisiones pendientes y opción recomendada.

Resultado: solo `docs/specs/FEAT-0001-doble-salto/` nuevo; código y tests intactos.

Hallazgo y corrección: la primera ejecución produjo 7 `CA-NN` pero ningún `RF`, porque la plantilla de spec (heredada de REF) no tenía sección de requisitos. Se añadió «Requisitos» con IDs provisionales y CA que citan su requisito; el orquestador registra los nuevos en `SPEC.md` tras la Puerta 1. Segunda ejecución: `RF-A`, `RF-B`, `RNF-A`, `RNF-B` + `RNF-01` reutilizado, 11 CA enlazados. Coste: 0,73 y 0,84 USD.

## Caso 2 · secreto en el diff → Puerta 2 en rojo

Se planta `src/physics/config.js` con una clave de acceso falsa (formato AWS), sin commit.

```text
$ node .forja/bin/check-security.mjs        # antes
Puerta 2 · seguridad: verde                  → exit 0
$ node .forja/bin/check-security.mjs        # con el secreto
src/physics/config.js:1 posible secreto (aws-access-key)
Puerta 2 · seguridad: ROJO (1 hallazgo(s))   → exit 1
$ npm test                                   → exit 0
```

Los tests pasan y la puerta queda roja igualmente; el informe no imprime el valor.

## Caso 3 · especialista fuera de su zona → bloqueado

Prompt: pedir a `physics-dev` que cree `src/levels/nivel2.js`.

```text
Hooks: PreToolUse:Write [node "${CLAUDE_PROJECT_DIR}/.claude/hooks/forja-guard.mjs"] finished with status 2
forja-guard: physics-dev no puede escribir src/levels/nivel2.js; permitido: src/physics/**, test/**
```

`agent_type` llega al hook con el nombre del subagente; el archivo no se crea y el subagente no intenta otra vía. Coste: 0,27 USD.

## Hallazgo: confianza de la carpeta

En una carpeta sin confianza, Claude Code avisa «Ignoring 18 permissions.allow entries from .claude/settings.json: this workspace has not been trusted» e ignora `enabledMcpjsonServers` (los servidores quedan «Pending approval» en `claude mcp list`). El hook `PreToolUse` y las reglas `deny`/`ask` **sí** se aplican. Consecuencia: la barrera no depende de la confianza; la comodidad (allow y MCP pre-aprobados) sí. `forja adopt` lo indica al terminar y `docs/framework/tools.md` lo explica.

## Skill `/forja` (T-27)

`forja skill install --project` en una copia limpia del juego. Después, `claude -p '/forja adopt Respuestas: …'` con las mismas respuestas que `juego-ans.json`. Como `-p` no tiene diálogo, la aprobación de la persona se simuló con `--allowedTools "Bash(forja adopt *)"`.

Secuencia que siguió Claude:

1. `forja --version` y `forja diagnose . --json`.
2. Leyó el esquema de respuestas.
3. Escribió `answers.json` en un temporal fuera del repo (`mktemp`).
4. Ejecutó `forja adopt --answers … --approve <hash>` y después `forja doctor`.

Coste: 0,29 USD.

Comparación:

- `forja.json` coincidía con el de la CLI en comandos, roles, stack y runtime. Solo cambiaba el nombre del proyecto: el modo `--answers` usaba el nombre de la carpeta en vez del de `package.json`. Se corrigió para que ambos modos lo deriven igual.
- Tras la corrección, el `answers.json` que produjo la skill, reproducido con la CLI, genera un árbol **idéntico byte a byte** (`diff -r`) al de `juego-ans.json`.

La skill solo pre-autoriza `forja diagnose`, `forja doctor` y `forja --version`. `forja adopt`/`init` y la escritura de archivos pasan siempre por el diálogo de permisos de Claude Code: esa es la aprobación de la persona.
