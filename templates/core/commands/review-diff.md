---
id: review-diff
description: Revisa los cambios actuales del repositorio sin modificar nada.
agent: qa-reviewer
---
Revisa únicamente los cambios siguientes y entrega hallazgos con archivo y línea. No edites archivos, no ejecutes comandos y no propongas commits.

Estado del árbol:

!`git status --short`

Diff de archivos rastreados:

!`git diff`

Si el diff está vacío, revisa los archivos no rastreados del estado y dilo explícitamente.
