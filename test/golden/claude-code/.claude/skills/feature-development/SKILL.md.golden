---
name: feature-development
description: Convierte un requerimiento en lenguaje natural en spec, plan, tareas y verificación antes de implementar. Úsala ante cualquier requerimiento nuevo o cambio de alcance; clasifica Fast Track, Feature o Critical.
---
# Desarrollo de features

## Cuándo usarla

Ante un requerimiento nuevo, un cambio de alcance o una funcionalidad que no está en `TASKS.md`, llegue con `/spec` o como prompt libre. Para ejecutar una tarea ya planificada usa `/feature`.

## Clasificación

| Nivel | Cuándo | Artefactos | Aprobación |
|---|---|---|---|
| **Fast Track** | Textos, estilos o corrección acotada sin cambiar comportamiento, datos ni contratos; como máximo 2 archivos | Tarea en `TASKS.md` con criterio, test y evidencia | Puerta 5 |
| **Feature** | Comportamiento, pantalla, endpoint o contrato nuevo | `docs/specs/FEAT-NNNN-slug/{SPEC,PLAN,TASKS,VERIFICATION}.md` | Puertas 1 y 5 |
| **Critical** | Arquitectura, seguridad, dependencias, datos, migraciones o despliegue | Lo anterior + análisis de riesgos | Puertas 1, 4 y 5 |

Si hay duda, sube de nivel.

## Flujo

Sigue `AGENTS.md` §8. Plantillas en `assets/`:

```text
docs/specs/FEAT-NNNN-slug/
├── SPEC.md          ← assets/spec-template.md          (requirement-analyst)
├── PLAN.md          ← assets/plan-template.md          (architect)
├── TASKS.md         ← assets/tasks-template.md         (orquestador)
└── VERIFICATION.md  ← assets/verification-template.md  (orquestador)
```

Numera `FEAT-NNNN` de forma secuencial. El `TASKS.md` global es el backlog del producto; el de la feature es el detalle de ejecución (`FT-NN`).

## Reglas

- Criterios de aceptación verificables, no impresiones. Cada `CA-NN` con su prueba prevista.
- Preguntas y supuestos explícitos; no inventes requisitos.
- Nada de secretos, credenciales ni datos personales en specs.
- No declares pruebas que no ejecutaste.
- Un cambio de alcance durante la implementación vuelve a la spec y al plan.
