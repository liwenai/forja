# TASKS — Forja · MVP-1 (Claude Code)

> **Fuente:** `SPEC.md` v0.3 · **Alcance:** MVP-1 (§13): `init`, `adopt` y `doctor` interactivos para Claude Code; subagentes; flujo prompt → spec → puertas.
> **Fuera de este backlog:** MVP-2 (adaptador OpenCode, RF-09), P1–P3.

## Convenciones

- Formato: `- [ ] T-NN Título (RF/RNF) · prioridad · dep: T-NN`.
- **Hecho cuando** = criterio de aceptación de la tarea.
- Una tarea solo se marca `[x]` con al menos una línea de evidencia (SPEC §6.3):
  `- Evidencia: \`<comando>\` → exit 0 · AAAA-MM-DD · sha <7+>`
- Un solo escritor por archivo: dos tareas en paralelo no tocan el mismo módulo.

## Hitos

| Hito             | Tareas      | Resultado visible                                                                  |
| ---------------- | ----------- | ---------------------------------------------------------------------------------- |
| H0 · Desbloqueo  | T-00, T-01  | Formatos de Claude Code verificados; núcleo de origen inventariado                 |
| H1 · Cimientos   | T-02 … T-04 | Repo con CLI vacía, esquemas y utilidades probadas                                 |
| H2 · Diagnóstico | T-05 … T-09 | `forja adopt` muestra el bloque "Detectado" sin escribir nada                      |
| H3 · Generación  | T-10 … T-17 | Plan, diff y escritura en rama `forja/adopt` para Claude Code                      |
| H4 · Asistente   | T-18 … T-22 | `npx forjacli` completo, interactivo y con `--answers`                                |
| H5 · Doctor      | T-23 … T-25 | `forja doctor` verde/rojo con DOC-01…DOC-13                                        |
| H6 · Validación  | T-26 … T-30 | Golden files, flujo prompt → spec probado, aceptación sobre _reference project_ |

Ruta crítica: T-00 → T-12 → T-13 → T-16 → T-17 → T-22 → T-29.

---

## H0 · Desbloqueo

- [x] T-00 Verificar formatos vigentes de Claude Code (RF-21) · P0 · dep: —
  - Frontmatter de subagentes (`name`, `description`, `tools`, `model`), `.claude/commands/`, `.claude/skills/<n>/SKILL.md`, sintaxis de `permissions.allow/deny` en `settings.json`, entrada/salida de hooks `PreToolUse`, importación `@AGENTS.md` en `CLAUDE.md`, y confirmar que un subagente no puede lanzar subagentes.
  - Hecho cuando: `docs/research/claude-code-formats.md` con ejemplo mínimo de cada formato, enlace a la documentación oficial y fecha de consulta. Diferencias con SPEC §7.6 anotadas como cambios propuestos al SPEC.
  - Evidencia: `docs/research/claude-code-formats.md` · fuentes code.claude.com consultadas, cambios aplicados en SPEC v0.4 · 2026-12-02 · sha 3cb7dc6

- [x] T-01 Inventariar el marco de _reference project_ como fuente del núcleo v0.1.0 (RF-11) · P0 · dep: —
  - Hecho cuando: `docs/research/reference-inventario.md` lista cada archivo de origen (AGENTS.md, agentes, comandos, skill, 4 plantillas, checklist J01–J08) y lo clasifica como núcleo ◆, específico del dominio ◇ o descartado, con motivo.
  - Evidencia: `docs/research/reference-inventario.md` · lectura de AGENTS.md, 8 agentes, 6 comandos, 5 skills y 4 plantillas · 2026-12-02 · sha 0489124

## H1 · Cimientos

- [x] T-02 Scaffold del repo (RNF-10) · P0 · dep: —
  - TypeScript, ESM, Node ≥ 20, vitest, linter, `bin: forja`, `@clack/prompts` (S-8), CI con Linux/macOS/Windows.
  - Hecho cuando: `npx forjacli --version` y `npm test` pasan en CI en los 3 sistemas.
  - Evidencia: CI run 47036187543 (ubuntu, macos, windows × Node 20, 22) → success · 2026-12-02 · sha d4000bd

- [x] T-03 Esquemas JSON y validación (RF-04, §6.1) · P0 · dep: T-02
  - `forja.schema.json`, `answers.schema.json`, `diagnostico.schema.json`. Reglas de §6.1: roles core solo restringibles; `write` sin `**` raíz, `.git/**`, `forja.json`, `.forja/**`; `bash` sin commit/push/deploy ni `*`.
  - Hecho cuando: tests con casos válidos e inválidos por regla; mensajes de error con ruta del campo.
  - Evidencia: `npm run lint && npm run typecheck && npm test` → exit 0 (79 tests) · 2026-12-02 · sha a83d339

- [x] T-04 Utilidades base (RNF-01, RNF-02, RNF-07, RNF-12) · P0 · dep: T-02
  - Capa de escritura única (toda escritura pasa por un `Writer` que exige plan aprobado), normalización de rutas, hash del árbol de trabajo, directorio temporal fuera del repo, códigos de salida 0/1/2, salida con `NO_COLOR`, redacción de secretos en logs.
  - Hecho cuando: test que demuestra que sin plan aprobado el `Writer` lanza error; hash estable entre SO.
  - Evidencia: `npm run lint && npm run typecheck && npm test` → exit 0 (79 tests) · 2026-12-02 · sha a83d339

## H2 · Diagnóstico (solo lectura)

- [x] T-05 Detectar stack (RF-03) · P0 · dep: T-03, T-04
  - Lenguajes, gestor de paquetes, frameworks (Node, Python como mínimo) y monorepos.
  - Hecho cuando: fixtures `node-simple/`, `python-simple/`, `monorepo/` detectados correctamente.
  - Evidencia: `npm run lint && npm run typecheck && npm test` → exit 0 (105 tests) · 2026-12-02 · sha 44ef8fa

- [x] T-06 Detectar comandos, tests y CI (RF-03, DOC-07) · P0 · dep: T-05
  - Scripts de `package.json`, `Makefile`, `pyproject.toml`; comando de test/build/lint; workflows de GitHub Actions y GitLab CI; destino de release probable (Q-11).
  - Hecho cuando: cada fixture produce los comandos esperados en `diagnostico.json`.
  - Evidencia: `npm run lint && npm run typecheck && npm test` → exit 0 (105 tests) · 2026-12-02 · sha 44ef8fa

- [x] T-07 Detectar git, configuración de agentes y docs (RF-03, Q-13, Q-14) · P0 · dep: T-04
  - Rama, cambios sin commit, `AGENTS.md`, `CLAUDE.md`, `.claude/`, `.opencode/`, `.cursor/`, docs existentes.
  - Hecho cuando: fixtures `con-agents-md/`, `con-claude-md/`, `con-dot-claude/` reportados con sus rutas.
  - Evidencia: `npm run lint && npm run typecheck && npm test` → exit 0 (105 tests) · 2026-12-02 · sha 44ef8fa

- [x] T-08 Detectar posibles secretos sin exponer valores (RF-03, RNF-07, DOC-12) · P0 · dep: T-04
  - Patrones de claves comunes y `.env` versionados. Solo ruta, línea y tipo.
  - Hecho cuando: fixture `secreto-versionado/` detectado y test que busca el valor del secreto en toda la salida (stdout, JSON, temporal) y no lo encuentra.
  - Evidencia: `npm run lint && npm run typecheck && npm test` → exit 0 (105 tests) · 2026-12-02 · sha 44ef8fa

- [x] T-09 Ensamblar `diagnostico.json` e invariante de solo lectura (RF-02, RNF-02) · P0 · dep: T-05 … T-08
  - Hecho cuando: test que compara el hash del árbol antes y después del diagnóstico en todos los fixtures; `diagnostico.json` valida contra esquema y vive solo en el temporal.
  - Evidencia: `npm run lint && npm run typecheck && npm test` → exit 0 (105 tests) · 2026-12-02 · sha 44ef8fa

## H3 · Generación para Claude Code

- [x] T-10 Motor de plantillas determinista (RNF-01, §12) · P0 · dep: T-03
  - Sustitución con escape obligatorio de valores del usuario; sin evaluación de código; orden estable; finales de línea normalizados.
  - Hecho cuando: misma entrada → mismos bytes en 100 ejecuciones; test de inyección (valores con `{{`, `<!--`, backticks, `$()`) se escribe literal.
  - Evidencia: `npm run lint && npm run typecheck && npm test` → exit 0 (147 tests) · 2026-12-02 · sha 77f102e

- [x] T-11 Bloques marcados y fusión (RF-07, §6.4, DOC-09) · P0 · dep: T-10
  - Parser y validador de `forja:core` / `forja:user`; decisiones crear / fusionar / respetar; contenido previo de `AGENTS.md`/`CLAUDE.md` en bloque `forja:user id=legado`.
  - Hecho cuando: fixtures de fusión preservan byte a byte todo lo que está fuera de bloques ◆; marcadores desbalanceados → error claro.
  - Evidencia: `npm run lint && npm run typecheck && npm test` → exit 0 (147 tests) · 2026-12-02 · sha 77f102e

- [x] T-12 Contenido del núcleo v0.1.0, neutral al runtime (RF-11, RF-12, RF-13, RF-26, RF-27) · P0 · dep: T-01
  - `AGENTS.md` (ciclo, seguridad, DoD, protocolo §9 incluido §9.0 "todo prompt de cambio entra al flujo"), `docs/framework/{delegation,release-gate,tools}.md`, `docs/specs/README.md`, 4 plantillas FEAT (SPEC, PLAN, TASKS, VERIFICATION), comandos `/spec /feature /qa /check /review-diff /docs`, skill `feature-development`, definiciones de los 4 subagentes base, plantillas de `SPEC.md` y `TASKS.md` del proyecto.
  - Incluye el script de chequeo de seguridad de la Puerta 2 (secretos en el diff + auditoría de dependencias si cambiaron), sin dependencias. Ruta: `.forja/bin/check-security.mjs` (SPEC §5).
  - Hecho cuando: revisión humana del contenido aprobada (Puerta 1 de esta tarea) y todas las referencias internas resuelven.
  - Avance: plantillas en `templates/core/`, 41 tests (render completo/mínimo, marcadores, referencias, privilegios, script de Puerta 2) · sha 6f9180c.
  - Evidencia: revisión humana aprobada (Puerta 1) · 2026-12-02 · sha 6f9180c

- [x] T-13 Adaptador Claude Code: instrucciones, subagentes, comandos y skills (RF-21, RF-25) · P0 · dep: T-00, T-10, T-12
  - `CLAUDE.md` (orquestador = sesión principal, importa `@AGENTS.md`), `.claude/agents/` (4 base + especialistas de `forja.json`, `tools` mínimos; `qa-reviewer` y `security-auditor` sin Edit/Write), `.claude/skills/` (incluye `/spec` … como skills invocables). Ningún subagente con `Agent` en `tools`.
  - Hecho cuando: golden files del fixture `vacio/`; Claude Code lista los subagentes y comandos sin errores (evidencia: captura o salida).
  - Evidencia: `claude -p` en repo generado → exit 0 · carga 6 subagentes, 7 skills y 3 MCP (docs/research/prueba-flujo.md) · 2026-12-03 · sha 14854a1

- [x] T-14 Adaptador Claude Code: permisos en `settings.json` (RF-21, DOC-05) · P0 · dep: T-13
  - `allow` desde `forja.json.commands` y permisos de roles; `ask` para `git commit` (Puerta 5, S-9); `deny` fijo para push y deploy.
  - Hecho cuando: test de traducción 1:1 por rol; `git commit` en `ask`; `git push` siempre en `deny`.
  - Evidencia: `npm run lint && npm run typecheck && npm test` → exit 0 (257 tests) · 2026-12-02 · sha c447c1c

- [x] T-15 Hook `forja-guard.mjs` (RF-21, §12) · P0 · dep: T-00, T-14
  - Lee `forja.json`; rol por `agent_type` (sin él = orquestador); bloquea `Edit`/`Write`/`NotebookEdit` fuera de los patrones del rol push/deploy en `Bash` en cualquier forma (`git -C . push`); commit bloqueado en subagentes y forzado a `ask` en el orquestador; falla cerrado; sin dependencias.
  - Hecho cuando: tests con entradas simuladas del hook: escritura permitida pasa, fuera de patrón se bloquea, `forja.json` ilegible bloquea.
  - Evidencia: `npm run lint && npm run typecheck && npm test` → exit 0 (257 tests) · 2026-12-02 · sha c447c1c

- [x] T-16 Plan y diff (RF-05, RF-06) · P0 · dep: T-11, T-13, T-14
  - Calcula crear / fusionar / respetar por archivo, conflictos y referencias rotas; genera `forja-plan.md`, diff completo y hash del plan.
  - Hecho cuando: cada archivo del diff aparece clasificado; el hash cambia si cambia cualquier byte del plan.
  - Evidencia: `npm run lint && npm run typecheck && npm test` → exit 0 (269 tests) · 2026-12-02 · sha 4e1390e

- [x] T-17 Escritura en rama propia (RF-07, RF-08, RNF-03, RNF-04) · P0 · dep: T-16
  - Exige repo git y plan aprobado (hash); aborta si hay cambios sin commit en archivos afectados (`--allow-dirty` acotado); crea `forja/adopt` (o `--branch`); escribe; guarda `.forja/base/` y `.forja/diagnostico.json`; `TASKS.md` del proyecto con T-00 Diagnóstico cerrada y evidencia. Nunca hace commit.
  - Hecho cuando: test de idempotencia (segunda ejecución sin cambios); test que confirma que no hay commits nuevos; rama existente → código 2.
  - Evidencia: `npm run lint && npm run typecheck && npm test` → exit 0 (269 tests) · 2026-12-02 · sha 4e1390e

## H4 · Asistente interactivo

- [x] T-18 Marco del asistente (RF-22, RNF-14) · P0 · dep: T-02, T-04
  - Flujo con `@clack/prompts`; ayuda con `?`; cancelación en cualquier paso sin escribir; respuestas en el temporal; `--resume`; ofrecer guardar `answers.json` al final.
  - Hecho cuando: test con stdin scriptado que cancela en cada paso y verifica repo intacto.
  - Evidencia: `npm run lint && npm run typecheck && npm test` → exit 0 (282 tests) · 2026-12-03 · sha 0142adf

- [x] T-19 Catálogo de preguntas Q-00…Q-14 (RF-04, RF-24) · P0 · dep: T-09, T-18
  - Q-00 runtime primero (Claude Code activo; OpenCode visible como "próximamente"); reglas de omisión y valores por defecto de SPEC §7.0; confirmación en bloque de lo detectado; resumen de subagentes a crear.
  - Hecho cuando: en `node-simple/` el asistente hace ≤ 8 preguntas; cada pregunta tiene valor por defecto.
  - Evidencia: `npm run lint && npm run typecheck && npm test` → exit 0 (282 tests) · 2026-12-03 · sha 0142adf

- [x] T-20 Sugeridor de especialistas (RF-25, Q-08) · P0 · dep: T-05
  - Propone subagentes especialistas y sus patrones de escritura a partir de la estructura de carpetas; editable; verifica que dos especialistas no compartan escritura.
  - Hecho cuando: fixture con `src/physics`, `src/levels` sugiere `physics-dev` y `level-dev` sin solapes.
  - Evidencia: `npm run lint && npm run typecheck && npm test` → exit 0 (282 tests) · 2026-12-03 · sha 0142adf

- [x] T-21 Modo no interactivo (RF-23) · P0 · dep: T-19
  - `--answers <archivo>`, `--runtime <id>`; sin TTY y sin respuestas → código 2 con la lista de lo que falta.
  - Hecho cuando: golden files idénticos entre modo interactivo y `--answers` equivalente.
  - Evidencia: `npm run lint && npm run typecheck && npm test` → exit 0 (282 tests) · 2026-12-03 · sha 0142adf

- [x] T-22 Comandos `forja`, `forja init` y `forja adopt` de punta a punta (RF-01, RF-02, RF-06) · P0 · dep: T-17, T-19, T-20, T-21
  - `npx forjacli` decide init/adopt y lo confirma; ambos terminan ejecutando `doctor`.
  - Hecho cuando: init en `vacio/` y adopt en `con-claude-md/` terminan con `doctor` verde; abortar en la aprobación deja el repo intacto.
  - Evidencia: `npm run lint && npm run typecheck && npm test` → exit 0 (282 tests) · 2026-12-03 · sha 0142adf

## H5 · Doctor

- [x] T-23 Marco de `doctor` + DOC-01, DOC-02, DOC-09 (RF-10) · P0 · dep: T-03, T-11
  - Salida agrupada con archivo y línea, `--json`, códigos de salida.
  - Hecho cuando: un fixture rojo por check y `marco-sano/` verde.
  - Evidencia: `npm run lint && npm run typecheck && npm test` → exit 0 (303 tests; un fixture rojo por DOC-XX, marco-sano verde, 5 000 archivos < 2 s) · 2026-12-03 · sha 834ea0e

- [x] T-24 Checks de trazabilidad: DOC-03, DOC-04, DOC-06, DOC-11 (RF-10, §6.2, §6.3) · P0 · dep: T-23
  - Parser de IDs RF/RNF/T/FEAT/CA, evidencia y veredicto de release en Markdown.
  - Hecho cuando: un fixture rojo por check; sin falsos positivos en `marco-sano/`.
  - Evidencia: `npm run lint && npm run typecheck && npm test` → exit 0 (303 tests; un fixture rojo por DOC-XX, marco-sano verde, 5 000 archivos < 2 s) · 2026-12-03 · sha 834ea0e

- [x] T-25 Checks de configuración: DOC-05, DOC-07, DOC-08, DOC-10, DOC-12, DOC-13 (RF-10, RNF-05) · P0 · dep: T-14, T-23
  - DOC-08 compara `.claude/` y bloque ● de `CLAUDE.md` contra lo que generaría `forja.json`.
  - Hecho cuando: un fixture rojo por check; `doctor` < 2 s en repo sintético de 5 000 archivos.
  - Evidencia: `npm run lint && npm run typecheck && npm test` → exit 0 (303 tests; un fixture rojo por DOC-XX, marco-sano verde, 5 000 archivos < 2 s) · 2026-12-03 · sha 834ea0e

## H6 · Validación

- [x] T-26 Fixtures, golden files e invariantes (RNF-01, RNF-02, RNF-04, RNF-13) · P0 · dep: T-22, T-25
  - Batería completa de SPEC §11; cobertura ≥ 90 % en merge, doctor y adaptador.
  - Hecho cuando: `npm test` verde en CI en los 3 SO con informe de cobertura.
  - Evidencia: `npm run coverage` → exit 0 (330 tests; merge 98 %, doctor 96 %, adaptadores 96 %; 31 golden) · 2026-12-03 · sha 14854a1

- [x] T-27 Skill `/forja` para Claude Code (RF-04) · P1 · dep: T-21
  - Entrevista conversacional dentro de Claude Code que produce `answers.json` y llama a `forja adopt --answers`.
  - Hecho cuando: sesión de prueba produce el mismo resultado que el asistente CLI con respuestas equivalentes.
  - Evidencia: `claude -p '/forja adopt …'` → exit 0; respuestas de la skill reproducidas con la CLI → `diff -r` idéntico (docs/research/prueba-flujo.md) · 2026-12-03 · sha 7d7e703

- [x] T-28 Prueba del flujo instalado: prompt → spec → puertas (RF-26, RF-27) · P0 · dep: T-22
  - En un repo generado, escribir un prompt de cambio sin comando: debe clasificarse, producir `FEAT-NNNN/SPEC.md` con RF y CA, y detenerse en la Puerta 1. Con un secreto plantado en el diff, la Puerta 2 debe quedar en rojo. Un subagente especialista que intente escribir fuera de sus patrones debe ser bloqueado.
  - Hecho cuando: `docs/research/prueba-flujo.md` con transcripción resumida y archivos resultantes de los 3 casos.
  - Evidencia: `claude -p` × 4 → exit 0 · 3 casos en verde (docs/research/prueba-flujo.md) · 2026-12-03 · sha 14854a1

- [x] T-29 Aceptación: `adopt` sobre copia de _reference project_ (OBJ-1) · P0 · dep: T-26, T-28
  - Hecho cuando: `doctor` verde; ningún archivo previo alterado fuera de bloques marcados (diff revisado); Claude Code carga subagentes y comandos.
  - Evidencia: `forja doctor` sobre copia adoptada de REF → exit 0 (verde, 27 avisos); `claude -p` carga 7 subagentes, 8 skills y 3 MCP (docs/research/aceptacion-reference.md) · 2026-12-03 · sha 9d2c550

- [x] T-30 Documentación de usuario y preparación de publicación (OBJ-2) · P1 · dep: T-29
  - README con instalación, uso típico (`npx forjacli`), ejemplo de flujo y alternativa manual de herramientas opcionales; paquete listo para `npm publish`. **La publicación la hace una persona.**
  - Hecho cuando: `npm pack` genera un paquete que funciona con `npx` desde un directorio limpio.
  - Evidencia: `npm pack` + `npm install -g --prefix <tmp>` + `forja adopt`/`forja doctor` en directorio limpio → exit 0 (verde) · 2026-12-03 · sha 6698e98
  - Paquete `forjacli` 0.1.0 (MIT), comando `forja`; `npx forjacli` verificado con el tarball. Pendiente de la persona: `npm publish`.

## MVP-2 · OpenCode y Codex

- [ ] T-31 Adaptador OpenCode: `opencode.json` y `.opencode/` desde `forja.json` (RF-09) · P0 · dep: T-30
  - Agentes, comandos y skills con los permisos por rol de `forja.json`; Q-00 habilita OpenCode; DOC-08 compara `.opencode/`.
  - Hecho cuando: `forja adopt --runtime opencode` sobre una copia de _reference project_ genera un marco equivalente al suyo y `doctor` queda verde.

- [ ] T-32 Adaptador Codex: marco basado en `AGENTS.md` con las mismas specs, puertas y evidencia (RF-17) · P2 · dep: T-31
  - Q-00 habilita Codex; permisos por rol y chequeo de seguridad equivalentes a los de Claude Code donde Codex lo permita; DOC-08 compara sus derivados.
  - Hecho cuando: `forja adopt --runtime codex` sobre una copia del juego de prueba genera un marco que Codex carga y `doctor` queda verde.

---

## Registro de evidencia

| Tarea | Comando | Exit | Fecha | SHA |
| ----- | ------- | ---- | ----- | --- |
| —     | —       | —    | —     | —   |
| T-02 | CI run 47036187543, 3 SO × Node 20/22 | 0 | 2026-12-02 | d4000bd |
| T-05…T-09 | `npm run lint && npm run typecheck && npm test` (105 tests) | 0 | 2026-12-02 | 44ef8fa |
| T-10, T-11 | `npm run lint && npm run typecheck && npm test` (147 tests) | 0 | 2026-12-02 | 77f102e |
| T-12 | revisión humana del contenido del núcleo | — | 2026-12-02 | 6f9180c |
| T-14, T-15 | `npm run lint && npm run typecheck && npm test` (257 tests) | 0 | 2026-12-02 | c447c1c |
| T-16, T-17 | `npm run lint && npm run typecheck && npm test` (269 tests) | 0 | 2026-12-02 | 4e1390e |
| T-18..T-22 | `npm run lint && npm run typecheck && npm test` (282 tests) + adopt real con la CLI compilada en un clon | 0 | 2026-12-03 | 0142adf |
| T-23..T-25 | `npm run lint && npm run typecheck && npm test` (303 tests) | 0 | 2026-12-03 | 834ea0e |
| T-13, T-26, T-28 | `npm run coverage` + `claude -p` (prueba-flujo.md) | 0 | 2026-12-03 | 14854a1 |
| T-29 | `forja doctor` en copia de REF + `claude -p` | 0 | 2026-12-03 | 9d2c550 |
| T-30 | `npm pack` + instalación aislada + `forja doctor` | 0 | 2026-12-03 | 6698e98 |
| T-27 | `claude -p /forja` + `diff -r` contra la CLI | 0 | 2026-12-03 | 7d7e703 |
