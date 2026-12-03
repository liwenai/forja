# Specs de features

<!-- forja:core id=specs version={{framework.version}} -->
Una carpeta por Feature o Critical: `FEAT-NNNN-slug/`, numeradas de forma secuencial.

```text
FEAT-NNNN-slug/
├── SPEC.md          # qué se necesita (requirement-analyst)
├── PLAN.md          # cómo se implementa (architect)
├── TASKS.md         # tareas FT-NN y estado (orquestador)
└── VERIFICATION.md  # evidencia real y veredicto (orquestador)
```

Los Fast Track no crean carpeta: se registran en el `TASKS.md` global. Plantillas en el skill `feature-development`.
<!-- /forja:core -->
