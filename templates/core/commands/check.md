---
id: check
description: Revisa un archivo contra criterios concretos, sin modificar nada.
agent: qa-reviewer
argument-hint: <archivo> <criterios>
---
Revisa contra criterios concretos: $ARGUMENTS

El primer elemento es el archivo; el resto, los criterios. Para cada criterio indica cumple / no cumple / no verificable, con `archivo:línea` como evidencia, y cita el texto de `SPEC.md`, `TASKS.md` o la spec de la feature del que sale. Si un criterio es ambiguo, dilo en vez de interpretarlo a favor del código. No edites archivos ni ejecutes comandos.
