# Puerta 6 · Autorización de release

<!-- forja:core id=release version={{framework.version}} -->
Ningún push a la rama de producción ni despliegue{{#if release.target}} ({{release.target}}){{/if}} se hace sin completar esta puerta:

1. Ejecutar `security-auditor` sobre el **commit exacto** que se publicará (SHA completo).
2. Obtener `VEREDICTO: AUTORIZADO` para ese commit. `RECHAZADO` o `BLOQUEADO` impiden publicar.
3. Registrar el veredicto y la sesión del auditor en `TASKS.md`.

Cualquier cambio posterior en código, dependencias, configuración o artefactos invalida la autorización y exige una auditoría nueva. Registrar el veredicto es administrativo y no la invalida.

La autorización del agente no sustituye la aprobación humana: el push y el despliegue los hace la persona.

## Formato del veredicto

```text
VEREDICTO: AUTORIZADO | RECHAZADO | BLOQUEADO
ALCANCE: <SHA completo>, <rama>, <destino>
HALLAZGOS:
- [severidad] archivo:línea — evidencia, impacto y remediación
RIESGOS RESIDUALES:
PRUEBAS EJECUTADAS:
SESIÓN: <id de la sesión del auditor>
```
<!-- /forja:core -->
