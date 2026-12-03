---
id: spec
description: Clasifica un requerimiento y, si es Feature o Critical, genera spec y plan antes de implementar.
agent: orchestrator
argument-hint: <requerimiento en lenguaje natural>
---
Nuevo requerimiento: $ARGUMENTS

Ejecuta el protocolo de features de `AGENTS.md` §8:

1. Clasifica (Fast Track / Feature / Critical), justifica el nivel y anúncialo.
2. Fast Track: implementa el cambio mínimo con su test, ejecuta la Puerta 2 y registra la evidencia en `TASKS.md`.
3. Feature o Critical: delega la spec en `requirement-analyst` y el plan en `architect`. Presenta spec, plan y preguntas, y **detente en la Puerta 1** hasta que la persona apruebe.
