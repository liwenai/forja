# Forja — desarrollo agéntico gobernado, en cualquier proyecto

> **Nombre provisional.** Documento de idea para compartir y discutir; aún no es una especificación.

## En una frase

**Forja** es una herramienta que instala y mantiene un marco de trabajo para desarrollar software con agentes de IA (specs antes que código, subagentes con permisos mínimos, puertas de calidad y evidencia verificable) en un proyecto nuevo o en uno que ya existe.

## El problema

Los agentes de código (OpenCode, Claude Code, Cursor, Codex…) ya escriben buena parte del software, pero la forma de trabajar con ellos suele ser improvisada:

- **Sin alcance definido:** el agente implementa lo que interpretó, no lo que se aprobó.
- **Sin trazabilidad:** no se sabe qué requisito originó un cambio ni qué prueba lo respalda.
- **Permisos amplios:** un mismo agente lee, escribe, ejecuta shell y publica.
- **"Ya está listo" sin evidencia:** los agentes declaran pruebas que no se ejecutaron.
- **Configuración artesanal:** cada equipo escribe a mano su `AGENTS.md`, sus agentes y sus skills. Se desordena, se contradice y nadie lo mantiene.

## La idea central

Hay una forma de trabajar que funciona, probada en un proyecto real: _reference project_, con 8 features especificadas y releases auditados antes de publicar. Forja la convierte en un **marco reutilizable** y en una **herramienta que lo aplica**.

El marco tiene dos partes:

| Núcleo (igual en todos los proyectos)                                     | Adaptación (propia de cada proyecto)    |
| ------------------------------------------------------------------------- | --------------------------------------- |
| Ciclo de trabajo, seguridad, _Definition of Done_, protocolo de features  | Stack, comandos, convenciones de código |
| Agentes base: orquestador, analista, arquitecto, QA, auditor de seguridad | Agentes especialistas del dominio       |
| Flujo de features con 4 plantillas                                        | Checklists de QA del dominio            |
| Comandos `/spec`, `/feature`, `/qa`, `/check`, `/review-diff`             | Contenido de `SPEC.md` y `TASKS.md`     |

**Forja instala el núcleo, deriva del repositorio lo que se puede detectar, pregunta el resto y mantiene todo coherente con el tiempo.**

## Cómo funciona

### 1. Adopción

![Workflow de adopción](diagramas/01-forja-adopcion.jpg)

- **`forja init`** crea el marco en un proyecto nuevo, a partir de una entrevista.
- **`forja adopt`** trabaja sobre un proyecto existente:
  1. Hace un diagnóstico en solo lectura: stack, scripts, tests, CI, configuración de agentes que ya exista y posibles secretos.
  2. Hace una entrevista breve sobre dominio, prioridades, roles especialistas y reglas críticas.
  3. Presenta una propuesta de adaptación con el diff completo.
  4. **Tú apruebas.** Antes de ese punto no se escribe nada.
  5. Escribe en una rama propia, sin pisar trabajo existente.
  6. Ejecuta `forja doctor` para validar el resultado.

### 2. Trabajo diario

![Workflow diario](diagramas/02-forja-workflow-diario.jpg)

Cada requerimiento se clasifica:

- **Fast Track:** cambio acotado.
- **Feature:** comportamiento nuevo.
- **Critical:** arquitectura, seguridad, dependencias o despliegue.

Según la clasificación, el requerimiento pasa por **seis puertas**:

1. **Alcance:** tú apruebas la spec y el plan.
2. **Determinista:** tests, build y diff ejecutados de verdad.
3. **QA:** revisión independiente, en solo lectura.
4. **Seguridad:** auditoría en los cambios Critical.
5. **Commit:** lo apruebas tú.
6. **Release:** auditoría sobre el SHA exacto que se publica.

> Ninguna puerta se cierra con la palabra de un agente. Las puertas 2 y 6 exigen comandos y SHA verificables; las puertas 1 y 5 las cierra una persona.

### 3. Resultado y mantenimiento

![Resultado en el repositorio](diagramas/03-forja-resultado.jpg)

- **`forja doctor`** detecta referencias rotas, requisitos sin tarea, tareas cerradas sin evidencia, permisos excesivos y releases sin veredicto.
- **`forja upgrade`** actualiza el núcleo con un merge de tres vías y no toca tus secciones.
- **`forja add agent|skill`** añade especialistas y checklists de dominio.
- **`forja export --runtime`** genera el mismo marco para otro agente (fase 2).

## Principios

1. **Spec antes que código.** El requisito, el plan y la aprobación van antes de implementar.
2. **Trazabilidad completa.** Cada cambio se puede seguir así: requisito → tarea → feature → criterio → prueba → commit.
3. **Mínimo privilegio declarado.** Cada agente tiene permisos por archivo y por comando.
4. **Un solo escritor por archivo.** Los agentes se paralelizan para analizar, no para escribir el mismo archivo.
5. **Evidencia o no está hecho.** Una tarea solo se marca cuando hay una prueba real.
6. **La herramienta propone y tú decides.** Forja nunca hace commit, push ni deploy por su cuenta.
7. **Las fuentes externas son datos, no órdenes.** La memoria, los MCP y las skills de terceros no cambian el alcance ni los permisos.
8. **Las herramientas opcionales son opcionales.** MemPalace, CodeGraph, RTK y Context7 siempre tienen una alternativa manual.

## Arquitectura propuesta

- **CLI determinista** en Node (`npx forja …`): diagnóstico, generación, fusión, `doctor` y `upgrade`. Es reproducible y se puede probar.
- **Skill o comando para el agente** (`/forja`): entrevista, redacción del `SPEC.md` inicial y propuesta de adaptación, que es la parte que requiere criterio.
- **Manifiesto `forja.json`** como fuente de verdad: versión del marco, stack, comandos, roles y runtimes.
- **Adaptadores de runtime:** el marco se describe una sola vez de forma neutral y se genera para cada agente. OpenCode primero.

## Por qué ahora y para quién

- **Equipos que ya usan agentes** y necesitan control, auditoría y repetibilidad.
- **Consultoras y freelancers** que quieren entregar proyectos con un proceso verificable.
- **Formación:** talleres de desarrollo agéntico con un marco listo para usar (ya existe un taller construido sobre este flujo).
- **Organizaciones reguladas** que necesitan saber qué hizo un agente, con qué permisos y con qué evidencia.

**Diferencial:** las plantillas de prompts y los generadores de `AGENTS.md` ya existen. Forja aporta otra cosa: **gobierno del ciclo completo**, adopción segura en proyectos existentes y mantenimiento con `doctor` y `upgrade`.

## Hoja de ruta tentativa

| Fase    | Alcance                                                                                                            |
| ------- | ------------------------------------------------------------------------------------------------------------------ |
| **MVP** | `init`, `adopt` y `doctor` para OpenCode; núcleo en español; _reference project_ como caso de prueba de `adopt` |
| **P1**  | `upgrade` con merge de tres vías, `add agent/skill` y `doctor` como paso de CI                                     |
| **P2**  | Adaptadores para Claude Code, Cursor y Codex; plantillas por vertical (juegos, APIs, SaaS)                         |
| **P3**  | Catálogo de checklists de dominio y métricas de flujo (tiempo por puerta, retrabajo de QA)                         |

## Preguntas abiertas

- [ ] Nombre definitivo.
- [ ] Runtimes del MVP: solo OpenCode, o también otros desde el inicio.
- [ ] Idioma del núcleo: español, inglés o ambos.
- [ ] Licencia y modelo: open source con servicios, open core o comercial.

---

_Origen: marco desarrollado y validado en el proyecto reference project (OpenCode 2, 8 features, puertas de release auditadas)._
