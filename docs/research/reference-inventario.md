# Inventario del marco de *reference project* (T-01)

> Fuente: `~/Projects/reference-project/` (solo lectura) · 2026-12-02
> Objetivo: decidir qué pasa al núcleo v0.1.0 de Forja (◆), qué queda como ejemplo de dominio (◇) y qué se descarta (✗).
> Ningún contenido del juego se copia a Forja; lo ◆ se generaliza (nombre del proyecto, comandos y dominio pasan a variables).

## Resumen

| Origen | Líneas | Destino | Clase |
|---|---|---|---|
| `AGENTS.md` | 211 | `templates/core/AGENTS.md` + anexos | ◆ (con partes ◇ y ✗) |
| `.opencode/agents/orchestrator.md` | 77 | Claude: sección orquestador de `CLAUDE.md` · OpenCode: `orchestrator.md` | ◆ |
| `.opencode/agents/requirement-analyst.md` | 49 | subagente base | ◆ casi literal |
| `.opencode/agents/architect.md` | 48 | subagente base | ◆ casi literal |
| `.opencode/agents/qa-reviewer.md` | 42 | subagente base genérico | ◆ estructura · ◇ checklist J01–J08 |
| `.opencode/agents/security-auditor.md` | 149 | subagente base | ◆ checklist · ◇ puntos 5–6 · permisos derivados del stack |
| `.opencode/agents/physics-dev.md`, `level-designer.md`, `game-designer.md` | 156 | ejemplos de especialistas (fixtures y docs) | ◇ |
| `.opencode/commands/spec.md`, `feature.md`, `qa.md`, `check.md`, `review-diff.md` | 79 | skills invocables | ◆ |
| `.opencode/commands/docs.md` | 16 | skill `/docs`, solo si se elige Context7 | ◆ condicional |
| `.opencode/skills/feature-development/` (SKILL + 4 plantillas) | 204 | skill del núcleo | ◆ casi literal |
| `.opencode/skills/game-qa/SKILL.md` | 42 | plantilla de `<dominio>-qa` | ◇ (forma ◆) |
| `.opencode/skills/game-physics/`, `level-design/` | 79 | ejemplos de dominio | ◇ |
| `.opencode/skills/video-creator/` | 32 | — | ✗ ajeno al marco |
| `.agents/skills/vite/`, `vitest/` | ~30 archivos | — | ✗ skills de terceros generadas |
| `opencode.json` | 31 | adaptador OpenCode (MVP-2) | ◆ `default_agent` · ✗ MCP concretos |

## `AGENTS.md` sección por sección

| § | Contenido | Destino | Clase |
|---|---|---|---|
| intro | "no constituye una barrera de seguridad" | `AGENTS.md` | ◆ |
| 1 | Fuentes de verdad (SPEC, TASKS, código como evidencia, discrepancias) | `AGENTS.md` | ◆ |
| 1.5 | "El MVP del taller es el salto" | — | ✗ |
| 2 | Ciclo analizar → planificar → implementar → verificar → entregar | `AGENTS.md` | ◆ |
| 3 | Convenciones de código (JS, física, arte original) | bloque `forja:user id=convenciones` desde entrevista (Q-09) y stack | ◇ |
| 4 | Comandos de trabajo y prohibidos (`reset --hard`, `clean -fd`, `audit fix --force`, watch) | `AGENTS.md` con comandos de `forja.json` | ◆ plantilla |
| 5 | Tabla de roles | `AGENTS.md`, generada desde `forja.json.roles` | ◆ |
| 5.1 | Contrato de delegación | `docs/framework/delegation.md` | ◆ literal |
| 5.2 | Ejecución asíncrona OpenCode (PR #63382, `sessionID`) | adaptador OpenCode; Claude: versión equivalente para subagentes en segundo plano | ◆ por runtime |
| 6 | Skills/comandos: "un skill no concede permisos", "no interpolar argumentos no confiables" | `AGENTS.md` | ◆ |
| 6.1 | Herramientas opcionales con alternativa manual | `docs/framework/tools.md` (solo las elegidas en Q-12) | ◆ condicional |
| 6.2 | MemPalace: consulta y registro | `tools.md`, bloque si se elige MemPalace | ◆ condicional |
| 7 | Seguridad y Git | `AGENTS.md` | ◆ |
| 7.1 | Puerta de release: auditor sobre SHA exacto, `VEREDICTO`, `sessionID`, invalidación | `docs/framework/release-gate.md` | ◆ literal |
| 8 | Protocolo de features (clasificación + 9 pasos) | `AGENTS.md` | ◆ + §9.0 de Forja |
| 9 | Definition of Done y formato de entrega | `AGENTS.md` | ◆ literal |
| CodeGraph | Bloque inyectado por la herramienta | — (lo gestiona CodeGraph) | ✗ |

## Generalización necesaria

- "reference project" → `{{project.name}}`; "nueva mecánica, pantalla, nivel, HUD" → lista por vertical o genérica ("comportamiento, pantalla, endpoint o contrato").
- `npm test`, `npm run build` → `{{commands.test}}`, `{{commands.build}}`; ausentes → instrucción de bloqueo explícita.
- Permisos de `security-auditor`: allowlist derivada del stack (`npm audit`, `pip-audit`, `cargo audit`…), variantes `rtk …` solo si se eligió RTK.
- `security-auditor` puntos 5–6 (sin red en runtime, arte licenciado) → reglas críticas del dominio (Q-09).
- `model: opencode-go/glm-5.3` → no se fija modelo (`inherit`).

## Lo que REF no tiene y Forja añade

| Falta en REF | Forja |
|---|---|
| Chequeo de seguridad en la Puerta 2 para todo cambio | RF-27 |
| Entrada por prompt libre sin `/spec` | §9.0 |
| Barrera técnica de escritura por rol (en REF son permisos de OpenCode; en Claude no existen por subagente) | `forja-guard.mjs` |
| Validación automática de coherencia | `forja doctor` |
| Bloques marcados para actualizar sin pisar | §6.4 |

## Diferencias con el SPEC a resolver

| Tema | REF | SPEC v0.4 | Propuesta |
|---|---|---|---|
| IDs de tareas de feature | `FT-NN` en `FEAT/TASKS.md` | `T-NN` | Adoptar `FT-NN` en la feature; `T-NN` en el backlog global |
| Formato del veredicto | `VEREDICTO:` / `ALCANCE:` / `HALLAZGOS:` / `RIESGOS RESIDUALES:` / `PRUEBAS EJECUTADAS:` | §6.3 propio | Adoptar el de REF; `doctor` lo parsea |
| Commit y push del orquestador | `ask` (el agente propone, la persona aprueba en el diálogo) | `deny` para todo agente | **Decisión pendiente** (ver abajo) |
| QA sin shell | qa-reviewer sin shell; el orquestador corre tests | igual | sin cambio |

### Decisión pendiente: commit en la Puerta 5

- **deny:** ningún agente puede ejecutar `git commit`; la persona lo escribe. Máxima garantía, más fricción.
- **ask (como REF):** el orquestador prepara el commit y Claude Code pide confirmación a la persona antes de ejecutarlo. La persona sigue cerrando la puerta. Subagentes: siempre `deny`. `push` y deploy: siempre `deny`.
