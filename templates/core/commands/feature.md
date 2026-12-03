---
id: feature
description: Planifica, implementa y valida una tarea ya registrada en TASKS.md.
agent: orchestrator
argument-hint: <T-NN o FEAT-NNNN/FT-NN>
---
Trabaja la tarea $ARGUMENTS.

1. Lee `SPEC.md`, `AGENTS.md`, `TASKS.md` y la carpeta de la feature si existe; identifica requisitos, dependencias y el estado real (`git status --short`). No sobrescribas cambios del usuario.
2. Propón un plan acotado: archivos, casos límite, pruebas y riesgos. Si altera alcance, dependencias o configuración, pide aprobación y detente.
3. Implementa en cambios mínimos o delega en el especialista dueño de los archivos. Un solo escritor por archivo.
4. Puerta 2: ejecuta tú mismo tests, build, `git diff --check` y `node .forja/bin/check-security.mjs`. Un reporte de subagente no es evidencia.
5. Puerta 3: con el diff estable, delega la revisión en `qa-reviewer` y espera su reporte. Si hay hallazgos, corrige y vuelve a validar.
6. Marca la tarea solo con evidencia real y prepara el commit para la Puerta 5.
