# Aceptación: `forja adopt` sobre una copia de *reference project* (T-29)

> 2026-12-03 · Clon de `~/Projects/reference-project` (commit 80c78ea) en un directorio temporal. El original no se tocó (`git status` vacío antes y después).
> Respuestas: los 3 especialistas de REF con sus mismas zonas de escritura (`physics-dev`, `level-designer`, `game-designer` de solo lectura), sus reglas críticas (sin red, arte original), checklist `game-qa`, release `github-pages` y Context7, CodeGraph, MemPalace y RTK.

## Plan y escritura

```text
Resumen: 28 crear · 2 fusionar · 2 respetar · Conflictos: ninguno
AGENTS.md              fusionar   contenido previo conservado en bloque forja:user id=legado
docs/specs/README.md   fusionar   contenido previo conservado en bloque forja:user id=legado
SPEC.md, TASKS.md      respetar   contenido del proyecto
Escritos 57 archivo(s) en la rama forja/adopt. Sin commit.
```

`git diff --stat` sobre archivos previos: solo `AGENTS.md` (+158) y `docs/specs/README.md` (+18), **solo inserciones**; el contenido original de ambos está íntegro dentro del bloque `legado`. `.opencode/`, `opencode.json`, `SPEC.md`, `TASKS.md`, `src/` y `tests/` sin cambios.

## `forja doctor`

```text
! DOC-03  T-11 cita RF-19 / RF-20, definidos en FEAT-0005 pero no registrados en SPEC.md
! DOC-04  T-00…T-10 y FT de FEAT-0001/0002 sin evidencia con sha (histórico anterior a Forja)
✓ 11 de 13 checks sin hallazgos
Resultado: verde (27 avisos) → exit 0
```

Los avisos son reales y útiles: REF nunca registró RF-19/RF-20 en su `SPEC.md` raíz, y su evidencia histórica no sigue el formato §6.3.

## Claude Code

Evento `init` en la copia adoptada: 7 subagentes (`architect`, `game-designer`, `level-designer`, `physics-dev`, `qa-reviewer`, `requirement-analyst`, `security-auditor`), 8 skills (`check`, `docs`, `feature`, `feature-development`, `game-qa`, `qa`, `review-diff`, `spec`) y 3 servidores MCP del proyecto `connected`.

## Cambios en Forja que salieron de esta prueba

| Hallazgo | Corrección |
|---|---|
| El esquema de respuestas exigía al menos un patrón de escritura por especialista; `game-designer` es de solo lectura | `write` puede estar vacío; el subagente recibe solo `Read, Glob, Grep` y la plantilla lo describe como rol de análisis |
| `doctor` solo entendía tareas en lista (`- [x] T-NN`); REF usa tablas y rangos (`RF-01–05`) | Tareas en tabla y rangos de IDs |
| La evidencia histórica de REF salía como error | `.forja/baseline.json` fija, en la primera adopción, lo ya cerrado: se informa como aviso; lo que se cierre después se exige completo |
| RF definidos en la spec de una feature y no en `SPEC.md` salían como inexistentes | Aviso que indica en qué feature está definido |
