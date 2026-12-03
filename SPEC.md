# SPEC — Forja

> **Estado:** borrador v0.6 · 2026-12-02 · v0.6: T-12 (`.forja/bin/check-security.mjs`, `commands.audit`, orquestador fuera de `roles`) · v0.5: T-01 (FT-NN, veredicto de REF, commit con `ask`) · v0.4: ajustes por T-00 (skills en vez de commands, guard por `agent_type`, DOC-13) · v0.3: primera pregunta = runtime (Claude Code u OpenCode); Claude Code se implementa primero; el prompt libre dispara el flujo completo (§9.0); chequeo de seguridad en todo cambio
> **Fuentes:** `IDEA.md`, `diagramas/01-forja-adopcion.jpg`, `diagramas/02-forja-workflow-diario.jpg`, `diagramas/03-forja-resultado.jpg`
> **Alcance de este documento:** MVP completo (P0) y requisitos de fases posteriores (P1–P3) con el detalle suficiente para planificarlos. Las decisiones tomadas por defecto ante preguntas abiertas están marcadas como **[SUPUESTO]** y se listan en §14.

---

## 1. Visión

**Forja** instala y mantiene, en un proyecto nuevo o existente, un marco de trabajo para desarrollar software con agentes de IA:

- specs antes que código,
- subagentes con permisos mínimos declarados,
- seis puertas de calidad,
- evidencia verificable para cada tarea y cada release.

Forja **propone y la persona decide**: nunca hace commit, push ni deploy.

### 1.1 Objetivos

| ID    | Objetivo                                              | Medida de éxito (MVP)                                                                                                   |
| ----- | ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| OBJ-1 | Adoptar el marco en un repo existente sin romper nada | `forja adopt` sobre _reference project_ termina con `forja doctor` en verde y cero archivos del usuario sobrescritos |
| OBJ-2 | Arrancar un proyecto nuevo con el marco listo         | `forja init` en carpeta vacía deja un repo con `doctor` verde y `/spec` usable en OpenCode y en Claude Code             |
| OBJ-3 | Mantener la coherencia del marco en el tiempo         | `forja doctor` detecta el 100 % de los casos de la batería de fixtures (§11)                                            |

### 1.2 No objetivos

- No es un agente de código ni sustituye a OpenCode / Claude Code / Cursor / Codex.
- No ejecuta despliegues ni gestiona CI más allá de ofrecer `doctor` como paso de CI (P1).
- No aloja servicios: es una CLI local más una skill para el agente.
- No genera código de la aplicación del usuario.

---

## 2. Usuarios

| Perfil                    | Necesidad principal                                            |
| ------------------------- | -------------------------------------------------------------- |
| Equipo que ya usa agentes | Control, auditoría y repetibilidad                             |
| Consultora / freelancer   | Entregar proyectos con un proceso verificable                  |
| Formación (talleres)      | Marco listo para usar en clase                                 |
| Organización regulada     | Saber qué hizo un agente, con qué permisos y con qué evidencia |

---

## 3. Glosario

| Término                    | Definición                                                                                                                                           |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Marco**                  | Conjunto de archivos (AGENTS.md, agentes, comandos, skills, plantillas, docs) que define la forma de trabajar                                        |
| **Núcleo** ◆               | Parte del marco igual en todos los proyectos. Propiedad de Forja; se actualiza con `forja upgrade`                                                   |
| **Derivado** ●             | Generado a partir del repositorio y de `forja.json` (p. ej. `opencode.json`, `.opencode/`, `CLAUDE.md`, `.claude/`). Se regenera; no se edita a mano |
| **Entrevista / usuario** ◇ | Contenido propio del proyecto (SPEC.md, TASKS.md, especialistas, checklists). Forja nunca lo sobrescribe                                             |
| **Runtime**                | Agente de código destino (OpenCode y Claude Code en MVP)                                                                                             |
| **Adaptador de runtime**   | Módulo que traduce la descripción neutral del marco al formato de un runtime                                                                         |
| **Puerta**                 | Punto de control que debe cerrarse con evidencia o con aprobación humana                                                                             |
| **Clasificación**          | Fast Track, Feature o Critical                                                                                                                       |
| **Evidencia**              | Registro de un comando ejecutado de verdad: comando, código de salida, fecha y SHA                                                                   |
| **Bloque marcado**         | Sección delimitada por marcadores `forja:` que permite fusionar sin pisar contenido del usuario (§6.4)                                               |

---

## 4. Arquitectura

```
┌────────────────────────┐        ┌─────────────────────────────┐
│ Skill /forja (opcional)│        │ CLI forja (determinista)    │
│ · entrevista           │──────▶ │ · diagnose  · plan  · apply │
│ · redacción SPEC.md    │ answers│ · doctor    · upgrade       │
│ · propuesta adaptación │  .json │ · add       · export        │
└────────────────────────┘        └──────────────┬──────────────┘
                                                 │
                       ┌─────────────────────────┼─────────────────────┐
                       ▼                         ▼                     ▼
              Plantillas del núcleo      forja.json (verdad)   Adaptadores runtime
              (neutrales, versionadas)                         (opencode, claude-code)
```

### 4.1 Componentes

| Componente                    | Responsabilidad                                                                                                                                              | Determinista                                  |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------- |
| **CLI** (`npx forjacli …`)       | Asistente interactivo (§7.0), diagnóstico, cálculo del plan y diff, escritura, fusión, `doctor`, `upgrade`                                                   | Sí: misma entrada → misma salida, byte a byte |
| **Skill `/forja`** (opcional) | Desde dentro del agente: entrevista más rica, redacción del `SPEC.md` inicial, propuesta razonada. Produce `answers.json` que la CLI consume con `--answers` | No (requiere criterio)                        |
| **Plantillas del núcleo**     | Marco descrito una vez, de forma neutral al runtime                                                                                                          | Sí                                            |
| **`forja.json`**              | Fuente de verdad: versión del marco, stack, comandos, roles, permisos, runtimes                                                                              | —                                             |
| **Adaptadores**               | Generan los archivos propios de cada runtime a partir de plantillas + `forja.json`                                                                           | Sí                                            |

**Regla de frontera:** toda escritura en disco la hace la CLI. La skill solo produce datos (`answers.json`, texto de SPEC.md) que la CLI valida contra esquema antes de usarlos.

### 4.2 Stack técnico **[SUPUESTO]**

- Node.js ≥ 20, TypeScript, ESM, distribuido en npm como `forja` (nombre provisional).
- Sin dependencias nativas. Dependencias mínimas: librería de prompts interactivos (S-8), parser de argumentos, validador JSON Schema, parser Markdown (para `doctor`), librería de diff/merge de tres vías.
- Tests: vitest + fixtures de repositorios en `test/fixtures/`.
- Funciona en Linux, macOS y Windows (rutas normalizadas).

---

## 5. Estructura generada en el proyecto

Lo que deja `forja init` / `forja adopt` (◆ núcleo, ● derivado, ◇ entrevista/usuario):

```
mi-proyecto/
├── AGENTS.md                         ◆ núcleo corto: ciclo, seguridad, DoD, protocolo
├── SPEC.md                           ◇ visión, RF/RNF, P0–P3, arquitectura
├── TASKS.md                          ◇ backlog T-XX, dependencias, registro de evidencia
├── forja.json                        ● manifiesto
├── opencode.json                     ● agente por defecto + MCP opcionales
├── .forja/
│   ├── base/                         ● copia de las plantillas instaladas (base del merge de 3 vías)
│   ├── diagnostico.json              ● último diagnóstico aprobado
│   └── bin/check-security.mjs        ◆ chequeo de seguridad de la Puerta 2 (sin dependencias)
├── docs/
│   ├── framework/                    ◆ anexos extraídos de AGENTS.md
│   │   ├── delegation.md             ◆ contrato de delegación, subagentes asíncronos
│   │   ├── release-gate.md           ◆ puerta del security-auditor
│   │   └── tools.md                  ◆ MCP opcionales y alternativa manual
│   └── specs/
│       ├── README.md                 ◆ convención FEAT-XXXX
│       └── FEAT-0001-slug/           ◇ una carpeta por Feature / Critical
│           ├── SPEC.md               ◇ qué (requirement-analyst)
│           ├── PLAN.md               ◇ cómo (architect)
│           ├── TASKS.md              ◇ descomposición y estado
│           └── VERIFICATION.md       ◇ evidencia real y veredicto
├── CLAUDE.md                         ● si runtime claude-code: importa AGENTS.md + bloque ◇ propio
├── .claude/                          ● si runtime claude-code (§7.6)
│   ├── settings.json                 ● permissions allow/deny + registro de hooks
│   ├── agents/                       ◆/◇ 4 subagentes base + especialistas (orquestador = sesión principal)
│   ├── skills/                       ◆/◇ /spec /feature /qa /check /review-diff /docs (skills invocables), feature-development, <dominio>-qa
│   └── hooks/forja-guard.mjs         ● hace cumplir permisos por archivo y comando
└── .opencode/                        ● si runtime opencode: generado por su adaptador
    ├── agents/
    │   ├── orchestrator.md           ◆ subagentes calculados desde forja.json
    │   ├── requirement-analyst.md    ◆ solo escribe docs/specs/**
    │   ├── architect.md              ◆ solo escribe docs/specs/**
    │   ├── qa-reviewer.md            ◆ genérico; carga la checklist del dominio
    │   ├── security-auditor.md       ◆ comandos de shell según el stack detectado
    │   └── <especialista>.md         ◇ p. ej. api-dev, physics-dev
    ├── commands/                     ◆ /spec /feature /qa /check /review-diff /docs
    └── skills/
        ├── feature-development/      ◆ flujo + 4 plantillas
        └── <dominio>-qa/             ◇ checklist del dominio (p. ej. J01–J08)
```

---

## 6. Modelo de datos

### 6.1 `forja.json`

Validado contra `schema/forja.schema.json` (publicado con la CLI).

```jsonc
{
  "$schema": "https://…/forja.schema.json",
  "framework": { "version": "0.1.0", "language": "es" },
  "project": { "name": "mi-proyecto", "domain": "videojuego plataformas 2D" },
  "stack": {
    "languages": ["typescript"],
    "packageManager": "npm",
    "frameworks": ["phaser"]
  },
  "commands": {
    "test": "npm test",
    "build": "npm run build",
    "lint": "npm run lint",
    "check": "git diff --check",
    "audit": "npm audit --audit-level=high"
  },
  "roles": [
    {
      "id": "physics-dev",
      "kind": "specialist", // core | specialist
      "description": "Física y colisiones",
      "permissions": {
        "write": ["src/physics/**", "test/physics/**"],
        "bash": ["npm test", "npm run build"]
      }
    }
  ],
  "qaChecklists": ["juego-qa"],
  "runtimes": ["opencode", "claude-code"],
  "release": { "target": "github-pages" },
  "tools": { "optional": ["context7", "codegraph", "mempalace", "rtk"] }
}
```

Reglas:

- Los roles `core` (requirement-analyst, architect, qa-reviewer, security-auditor) los define el núcleo; `forja.json` solo puede **restringir** sus permisos, nunca ampliarlos.
- El orquestador no figura en `roles`: es la sesión principal, sujeta a los permisos del runtime y a la aprobación humana. En Fast Track implementa él mismo.
- `commands.audit` (opcional): auditoría de dependencias que la Puerta 2 ejecuta si cambian manifiestos o lockfiles.
- Ningún permiso `write` puede ser `**` en la raíz ni incluir `.git/**`, `forja.json` o `.forja/**` salvo para el orquestador.
- Ningún permiso `bash` puede incluir `git commit`, `git push`, comandos de deploy ni comodín `*`.

### 6.2 Identificadores

| Elemento               | Formato                                  | Dónde             |
| ---------------------- | ---------------------------------------- | ----------------- |
| Requisito funcional    | `RF-NN`                                  | SPEC.md           |
| Requisito no funcional | `RNF-NN`                                 | SPEC.md           |
| Tarea                  | `T-NN` (T-00 reservada para Diagnóstico) | TASKS.md          |
| Tarea de feature       | `FT-NN`                                  | FEAT/TASKS.md     |
| Feature                | `FEAT-NNNN-slug`                         | docs/specs/       |
| Criterio de aceptación | `FEAT-NNNN/CA-NN`                        | FEAT/SPEC.md      |
| Prioridad              | `P0`–`P3`                                | SPEC.md, TASKS.md |

Cadena de trazabilidad obligatoria: **RF → T → FEAT → CA → FT → prueba → commit**.

### 6.3 Formato de evidencia (TASKS.md y VERIFICATION.md)

```markdown
- [x] T-03 Salto doble (RF-04, FEAT-0002) · P1
  - Evidencia: `npm test` → exit 0 · 2026-12-02 · sha 3f9c2e1
  - Evidencia: `npm run build` → exit 0 · 2026-12-02 · sha 3f9c2e1
```

Veredicto de release (formato heredado de *reference project*; lo emite `security-auditor` y el orquestador lo copia en TASKS.md con el sessionID):

```text
VEREDICTO: AUTORIZADO | RECHAZADO | BLOQUEADO
ALCANCE: <SHA completo, 40 caracteres>, <rama>, <destino>
HALLAZGOS:
- [severidad] archivo:línea — evidencia, impacto y remediación
RIESGOS RESIDUALES:
PRUEBAS EJECUTADAS:
SESIÓN: <sessionID o agent_id>
```

Una tarea `[x]` sin al menos una línea `Evidencia:` válida es un error de `doctor`.

### 6.4 Bloques marcados

Para fusionar sin pisar trabajo del usuario, todo archivo mixto usa marcadores:

```markdown
<!-- forja:core id=ciclo version=0.1.0 -->
… contenido del núcleo, lo gestiona Forja …
<!-- /forja:core -->

<!-- forja:user id=convenciones -->
… contenido del proyecto, Forja no lo toca …
<!-- /forja:user -->
```

- Fuera de marcadores = contenido del usuario.
- `upgrade` solo reescribe bloques `forja:core`; si el usuario editó uno, se aplica merge de tres vías (base en `.forja/base/`) y los conflictos se presentan, nunca se resuelven solos.
- En archivos JSON derivados se usa una clave `"//forja"` con la versión, y se regeneran completos.

---

## 7. Comandos de la CLI

Convenciones comunes:

- **Interactiva por defecto** (§7.0). `--answers <archivo>` para modo no interactivo (CI, tests, skill `/forja`).
- `--json`: salida legible por máquina.
- `--dry-run`: calcula y muestra, no escribe. **Por defecto en `adopt` y `upgrade` hasta confirmar.**
- `--yes` no existe para escrituras sobre repos existentes: la aprobación es explícita e interactiva o mediante `--approve <hash-del-plan>`.
- Códigos de salida: `0` OK / verde · `1` hallazgos (rojo) · `2` error de uso o entorno.
- Nunca ejecuta `git commit`, `git push` ni comandos de deploy.

### 7.0 Asistente interactivo (P0)

`npx forjacli` sin argumentos abre el asistente: detecta si el directorio está vacío (→ `init`) o tiene código (→ `adopt`) y lo confirma con la persona. `forja init` y `forja adopt` usan el mismo asistente.

**Principio: preguntar solo lo necesario.** Primero se deriva todo lo posible del repo; solo se pregunta lo que falta o lo que tiene confianza baja. Lo detectado se muestra para confirmar en bloque, no pregunta a pregunta.

**Flujo:**

```
◆ Forja · adoptar proyecto existente
│
◆ ¿Para qué agente es este setup?
│  ● Claude Code
│  ○ OpenCode
│
◇ Detectado ─────────────────────────────────────
│  Stack       TypeScript · npm · Phaser
│  Comandos    test: npm test · build: npm run build · lint: —
│  CI          GitHub Actions (1 workflow)
│  Agentes     CLAUDE.md, .claude/ (3 agentes)
│  Git         rama main · 2 archivos sin commit
│  ⚠ Secretos  1 posible: .env.example:4 (tipo: API key)
│
◆ ¿Es correcto?  ● Sí  ○ Editar
│
◆ Describe el dominio en una frase
│  › videojuego de plataformas 2D para navegador
│
◆ Subagentes especialistas sugeridos (según carpetas src/):   (multi, editable)
│  ◼ physics-dev   escribe src/physics/**, test/physics/**
│  ◼ level-dev     escribe src/levels/**
│  ◻ + añadir otro…
│
◆ Reglas críticas del dominio (una por línea, vacío para terminar)
│  › 60 fps mínimo en móvil
│
◆ Destino del release   ○ GitHub Pages  ○ npm  ○ Docker  ○ Otro  ○ Ninguno
│
◇ Subagentes a crear en .claude/agents/
│  base:         requirement-analyst · architect · qa-reviewer · security-auditor
│  especialistas: physics-dev · level-dev
│  orquestador:  sesión principal (CLAUDE.md)
│
◇ Resumen → forja-plan.md (12 crear · 2 fusionar · 1 respetar)
│
◆ ¿Qué hacemos?  ○ Ver diff  ○ Editar respuestas  ○ Aprobar y escribir  ○ Cancelar
└
```

**Catálogo de preguntas** (se omite la que ya tiene respuesta con confianza alta):

| ID   | Pregunta                                                                             | Se omite si…                                            | Por defecto                                               |
| ---- | ------------------------------------------------------------------------------------ | ------------------------------------------------------- | --------------------------------------------------------- |
| Q-00 | **Primera pregunta, siempre:** ¿setup para Claude Code u OpenCode? (selección única) | `--answers` o `--runtime`                               | Claude Code; si el repo solo tiene `.opencode/`, OpenCode |
| Q-01 | ¿init o adopt?                                                                       | directorio vacío o con código evidente                  | derivado                                                  |
| Q-02 | Confirmar stack y comandos detectados                                                | — (siempre se confirma, en bloque)                      | detectado                                                 |
| Q-03 | Comando faltante (test/build/lint)                                                   | detectado                                               | "ninguno" con aviso                                       |
| Q-05 | Dominio en una frase                                                                 | `--answers` o README con descripción clara (se propone) | propuesta desde README                                    |
| Q-06 | Usuarios / perfiles                                                                  | init: siempre · adopt: se propone desde docs            | —                                                         |
| Q-07 | Prioridades P0–P3 iniciales                                                          | adopt sin SPEC.md previo                                | se deja como hueco en SPEC.md                             |
| Q-08 | Subagentes especialistas y sus permisos                                              | —                                                       | sugeridos por estructura de carpetas                      |
| Q-09 | Reglas críticas del dominio                                                          | —                                                       | vacío permitido                                           |
| Q-10 | Checklist QA de dominio                                                              | —                                                       | `<dominio>-qa` vacía con plantilla                        |
| Q-11 | Destino del release                                                                  | detectado (workflow de deploy, `publishConfig`)         | detectado / "ninguno"                                     |
| Q-12 | Herramientas opcionales (MCP)                                                        | —                                                       | ninguna                                                   |
| Q-13 | Qué hacer con `AGENTS.md`/`CLAUDE.md` existentes                                     | no existen                                              | conservar en bloque `legado`                              |
| Q-14 | Cambios sin commit en archivos afectados                                             | árbol limpio                                            | cancelar                                                  |

**Reglas del asistente:**

- Toda pregunta tiene valor por defecto razonado y ayuda con `?`.
- Ctrl+C o "Cancelar" en cualquier punto → nada escrito en el repo (RF-06).
- Respuestas guardadas en el temporal; `forja adopt --resume` retoma.
- Al final se ofrece guardar `answers.json` para repetir en otro repo o en CI.
- Sin TTY y sin `--answers` → código 2 con la lista de respuestas que faltan.
- Los valores escritos por la persona son datos: se escapan, nunca se interpretan como plantilla o comando.
- Skill `/forja` opcional: dentro de Claude Code u OpenCode, el agente conduce la misma entrevista en lenguaje natural, redacta SPEC.md y llama a `forja adopt --answers`.

### 7.1 `forja init` (P0)

Proyecto nuevo.

1. Comprueba que el directorio está vacío o solo contiene `.git`.
2. Lanza el asistente interactivo (§7.0) o consume `--answers <archivo>`.
3. Genera plan + vista previa del árbol.
4. Tras aprobación, escribe el marco, `SPEC.md` borrador (huecos = preguntas) y `TASKS.md`.
5. Ejecuta `forja doctor`.

### 7.2 `forja adopt` (P0)

Proyecto existente. Fases (diagrama 01):

| Fase          | Quién                                   | Escribe en el repo        | Salida                                                   |
| ------------- | --------------------------------------- | ------------------------- | -------------------------------------------------------- |
| ① Diagnóstico | CLI                                     | **No**                    | `diagnostico.json` en directorio temporal fuera del repo |
| ② Entrevista  | CLI interactiva (§7.0) o skill `/forja` | **No**                    | `answers.json` en el mismo temporal                      |
| ③ Propuesta   | CLI (cálculo) + skill (redacción)       | **No**                    | `forja-plan.md` + diff completo                          |
| Aprobación    | Persona                                 | —                         | hash del plan aprobado                                   |
| ④ Escritura   | CLI                                     | Sí, en rama `forja/adopt` | archivos del marco                                       |
| ⑤ Validación  | CLI `doctor`                            | No                        | reporte verde/rojo                                       |

**① Diagnóstico** detecta, en solo lectura:

- stack (lenguajes, gestor de paquetes, frameworks),
- scripts (`package.json`, `Makefile`, `pyproject.toml`, etc.),
- tests y su comando,
- CI (`.github/workflows`, `.gitlab-ci.yml`…),
- `git status` (rama, cambios sin commit),
- configuración de agentes existente (`AGENTS.md`, `CLAUDE.md`, `.claude/`, `.opencode/`, `opencode.json`, `.cursor/`),
- documentación actual,
- posibles secretos (patrones de claves, `.env` versionados). **Solo se informa ruta y tipo, nunca el valor.**

**② Entrevista** cubre: dominio, usuarios, prioridades P0–P3, roles especialistas, reglas críticas del dominio, runtime(s), destino del release.

**③ Propuesta** (`forja-plan.md`) indica para cada archivo: **crear**, **fusionar** (con bloques marcados) o **respetar** (no se toca), más conflictos y referencias rotas detectadas. Bucle "ajustes" hasta que la persona aprueba o edita el plan.

**④ Escritura**:

- Requiere repo git. Si hay cambios sin commit en archivos que el plan toca → aborta con mensaje (código 2). `--allow-dirty` solo si los archivos tocados están limpios.
- Crea y cambia a la rama `forja/adopt` (falla si existe, salvo `--branch <nombre>`).
- Núcleo ◆: AGENTS.md, agentes, comandos, skills, plantillas.
- Derivado ●: `forja.json` y, por cada runtime elegido, sus archivos (`opencode.json` + `.opencode/`; `CLAUDE.md` + `.claude/`), con permisos por stack.
- Existente → fusión por secciones marcadas; **nunca se pisa**. Un `AGENTS.md` previo se conserva entero dentro de un bloque `forja:user id=legado`.
- `SPEC.md` borrador (si no existía) con huecos marcados como preguntas.
- `TASKS.md` con **T-00 Diagnóstico** cerrada y su evidencia (hash de `diagnostico.json`).
- Deja los cambios sin commit.

**⑤** `forja doctor`; si sale rojo, vuelve a ④ con las correcciones (bucle "rojo: corregir").

Final: "Listo para trabajar con `/spec`".

### 7.3 `forja doctor` (P0)

Solo lectura. Comprobaciones:

| ID     | Comprobación                                                                                                                                                 | Severidad |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------- |
| DOC-01 | `forja.json` válido contra esquema y versión del marco conocida                                                                                              | error     |
| DOC-02 | Referencias rotas: enlaces y rutas citadas en `.md` del marco que no existen                                                                                 | error     |
| DOC-03 | IDs huérfanos: RF sin tarea, tarea que cita RF/FEAT inexistente, IDs duplicados                                                                              | error     |
| DOC-04 | Tareas `[x]` sin evidencia válida (§6.3)                                                                                                                     | error     |
| DOC-05 | Permisos excesivos: `write` amplio, `bash` con comodín, commit/push/deploy permitidos, dos agentes con escritura sobre el mismo patrón                       | error     |
| DOC-06 | Releases registrados sin veredicto, o con SHA incompleto                                                                                                     | error     |
| DOC-07 | Comandos de `forja.json` que no existen en el proyecto (script ausente)                                                                                      | error     |
| DOC-08 | Derivados desincronizados: `.opencode/`, `opencode.json`, `.claude/` o el bloque ● de `CLAUDE.md` no coinciden con lo que generaría `forja.json`             | error     |
| DOC-09 | Marcadores desbalanceados o con `id` duplicado                                                                                                               | error     |
| DOC-10 | Bloques `forja:core` modificados respecto a `.forja/base/`                                                                                                   | aviso     |
| DOC-11 | Carpeta FEAT sin alguno de los 4 archivos, o FEAT cerrada sin VERIFICATION.md con veredicto                                                                  | error     |
| DOC-12 | Posibles secretos versionados                                                                                                                                | aviso     |
| DOC-13 | Frontmatter de subagentes y skills inválido: YAML roto, falta `name`/`description`, campos desconocidos, `tools` omitido, `Agent` en `tools` de un subagente | error     |

Salida: lista agrupada por ID con archivo y línea, y resumen verde/rojo. Con `--json`, un objeto por hallazgo `{id, severity, file, line, message}`.

### 7.4 `forja upgrade` (P1)

- Descarga/usa la nueva versión de plantillas del núcleo.
- Merge de tres vías **solo en bloques ◆** (base = `.forja/base/`, ours = archivo actual, theirs = nueva plantilla).
- Secciones ◇ no se tocan. Derivados ● se regeneran.
- Muestra diff y conflictos; escribe tras aprobación en rama `forja/upgrade-<version>`.
- Actualiza `.forja/base/` y `framework.version`.

### 7.5 `forja add agent <rol>` / `forja add skill <dom>` (P1)

- `add agent`: crea especialista con permisos por archivo y comando, lo registra en `forja.json` y en el orquestador; valida que no solape escritura con otro agente (principio 4).
- `add skill`: crea checklist de dominio `<dom>-qa` que carga el `qa-reviewer` genérico.

### 7.6 Adaptadores de runtime (P0)

Ambos parten de la misma descripción neutral (plantillas + `forja.json`). Solo se generan los runtimes elegidos.

| Concepto neutral                  | OpenCode                              | Claude Code                                                                                                                                                                     |
| --------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Instrucciones del proyecto        | `AGENTS.md`                           | `CLAUDE.md` que importa `@AGENTS.md` + bloque ◇ propio                                                                                                                          |
| Orquestador                       | `.opencode/agents/orchestrator.md`    | sesión principal, definida en `CLAUDE.md`                                                                                                                                       |
| Agente base / especialista        | `.opencode/agents/<rol>.md`           | `.claude/agents/<rol>.md` (subagente: `name`, `description`, `tools`)                                                                                                           |
| Comandos `/spec` …                | `.opencode/commands/`                 | `.claude/skills/<n>/SKILL.md` (los comandos se fusionaron en skills)                                                                                                            |
| Skills                            | `.opencode/skills/`                   | `.claude/skills/<nombre>/SKILL.md`                                                                                                                                              |
| Permisos de comando               | permisos del agente / `opencode.json` | `.claude/settings.json` → `permissions.allow` / `deny` (p. ej. `Bash(npm test)`)                                                                                                |
| Permisos de escritura por archivo | permisos del agente                   | `tools` restringidos por subagente + hook `PreToolUse` (`forja-guard.mjs`) que identifica el rol por `agent_type` y bloquea `Edit`/`Write`/`NotebookEdit` fuera de sus patrones |
| Commit (Puerta 5)                 | `ask` en el orquestador               | `ask`: `Bash(git commit *)`: el orquestador lo prepara y la persona confirma en el diálogo. Subagentes: el guard lo bloquea |
| Prohibidos siempre                | push, deploy                          | `deny`: `Bash(git push *)`, deploy + el guard inspecciona `Bash` (los deny se esquivan con `git -C . push`) |

Notas Claude Code:

- **Orquestador = sesión principal.** Las puertas 1 y 5 exigen a la persona en la conversación, así que el orquestador no es un archivo en `.claude/agents/`: es el rol que `CLAUDE.md` asigna a la sesión principal. Ningún subagente generado incluye `Agent` en `tools`: solo el orquestador delega. Ella clasifica, delega en los subagentes, corre la Puerta 2 y registra evidencia. En OpenCode sí se genera `orchestrator.md`.
- **Subagentes que crea Forja** en `.claude/agents/`: `requirement-analyst`, `architect`, `qa-reviewer`, `security-auditor` + un archivo por especialista de Q-08. Cada uno con `description` que indica cuándo usarlo, `tools` mínimos y patrones de escritura en `forja.json`.
- Los roles de solo lectura (`qa-reviewer`, `security-auditor`) no reciben `Edit`/`Write`.
- `forja-guard.mjs` lee `forja.json`, no tiene dependencias y falla cerrado: si no puede decidir, bloquea. Rol = `agent_type` de la entrada del hook; sin `agent_type` = orquestador. En `Bash`: push y deploy bloqueados en cualquier forma; commit bloqueado en subagentes y forzado a `ask` (confirmación humana) en el orquestador, también en formas como `git -C . commit`. Bloquea con `exit 2` y motivo en stderr; fuerza confirmación con `permissionDecision: "ask"`.
- Los permisos de `settings.json` son globales a la sesión; lo específico de cada rol vive en `tools` del subagente y en el guard.
- `CLAUDE.md` existente: su contenido pasa a un bloque `forja:user id=legado` (Q-13).
- Formatos verificados en `docs/research/claude-code-formats.md` (T-00, 2026-12-02).

### 7.7 `forja export --runtime <nombre>` (P2)

Genera el mismo marco para Cursor o Codex a partir de `forja.json`, o añade un runtime del MVP a un proyecto que no lo tenía, sin tocar los derivados de otros runtimes.

---

## 8. Requisitos funcionales

| ID    | Requisito                                                                                                                                                                     | Prioridad | Criterios de aceptación                                                                                                 |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------- |
| RF-01 | `forja init` crea el marco completo en un proyecto vacío a partir de una entrevista                                                                                           | P0        | Árbol §5 generado; `doctor` verde; `SPEC.md` con huecos marcados                                                        |
| RF-02 | `forja adopt` diagnostica un repo existente sin escribir en él                                                                                                                | P0        | Hash del árbol de trabajo idéntico antes y después de ①–③                                                               |
| RF-03 | El diagnóstico detecta stack, scripts, tests, CI, git status, config de agentes, docs y posibles secretos                                                                     | P0        | Fixtures Node, Python y monorepo detectados correctamente; secretos reportados sin valor                                |
| RF-04 | La entrevista recoge dominio, usuarios, P0–P3, especialistas, reglas críticas, runtimes y destino de release, y produce `answers.json` válido                                 | P0        | `answers.json` valida contra esquema; mismo resultado vía asistente CLI, skill o `--answers`                            |
| RF-05 | `adopt` presenta `forja-plan.md` con crear/fusionar/respetar por archivo y diff completo                                                                                      | P0        | Cada archivo del diff aparece clasificado; conflictos y refs rotas listados                                             |
| RF-06 | Nada se escribe en el repo antes de la aprobación explícita del plan                                                                                                          | P0        | Test: abortar en la aprobación deja el repo intacto                                                                     |
| RF-07 | La escritura ocurre en una rama propia y no sobrescribe contenido del usuario                                                                                                 | P0        | Rama `forja/adopt` creada; contenido previo preservado byte a byte fuera de bloques ◆                                   |
| RF-08 | Se genera `TASKS.md` con T-00 Diagnóstico cerrada con evidencia                                                                                                               | P0        | `doctor` DOC-04 no la marca                                                                                             |
| RF-09 | El adaptador OpenCode genera `opencode.json` y `.opencode/` (agentes, comandos, skills) con los permisos de `forja.json`                                                      | P0        | Cargado por OpenCode sin errores; permisos traducidos 1:1                                                               |
| RF-21 | El adaptador Claude Code genera `CLAUDE.md` y `.claude/` (subagentes, comandos, skills, `settings.json`, hooks) con los permisos de `forja.json` (§7.6)                       | P0        | Claude Code carga subagentes y comandos; escritura fuera de patrones bloqueada por hook; commit/push denegados          |
| RF-22 | La CLI es interactiva por defecto y solo pregunta lo que no puede derivar (§7.0)                                                                                              | P0        | En fixture `node-simple/` el asistente pregunta ≤ 8 cosas; cada pregunta trae valor por defecto; Ctrl+C no escribe nada |
| RF-23 | Modo no interactivo con `--answers` para CI y tests; sin TTY y sin `--answers` falla con código 2 indicando qué falta                                                         | P0        | Golden files idénticos entre modo interactivo y `--answers` equivalente                                                 |
| RF-10 | `forja doctor` ejecuta DOC-01…DOC-13 y devuelve verde/rojo con código de salida                                                                                               | P0        | 100 % de fixtures de §11 detectados; sin falsos positivos en repo limpio                                                |
| RF-11 | El núcleo incluye AGENTS.md, 5 agentes base, comandos `/spec /feature /qa /check /review-diff /docs`, skill `feature-development` con 4 plantillas y anexos `docs/framework/` | P0        | Presentes y con referencias válidas                                                                                     |
| RF-12 | El orquestador clasifica en Fast Track / Feature / Critical y sube de nivel ante la duda                                                                                      | P0        | Reglas escritas en AGENTS.md (§9.1)                                                                                     |
| RF-24 | La primera pregunta del asistente es el runtime (Claude Code u OpenCode) y determina qué adaptador se usa                                                                     | P0        | Con `--runtime claude-code` no se genera nada de OpenCode y viceversa                                                   |
| RF-25 | Forja crea los subagentes base y los especialistas elegidos, con permisos mínimos                                                                                             | P0        | 4 subagentes base + N especialistas en `.claude/agents/`; DOC-05 verde                                                  |
| RF-26 | Un prompt en lenguaje natural, sin comando, entra al flujo: se clasifica y se convierte en especificación formal antes de tocar código (§9.0)                                 | P0        | Prompt de prueba produce `FEAT-NNNN/SPEC.md` con RF y CA, y se detiene en Puerta 1                                      |
| RF-27 | Chequeo de seguridad determinista en la Puerta 2 para toda clase de cambio                                                                                                    | P0        | Secreto plantado en fixture → Puerta 2 en rojo                                                                          |
| RF-13 | El protocolo aplica las 6 puertas según clasificación (§9.2)                                                                                                                  | P0        | Reglas escritas en AGENTS.md y `release-gate.md`                                                                        |
| RF-14 | `forja upgrade` actualiza el núcleo con merge de tres vías sin tocar secciones ◇                                                                                              | P1        | Fixture con bloque ◆ editado produce conflicto presentado, no sobrescritura                                             |
| RF-15 | `forja add agent` / `add skill` añaden especialistas y checklists                                                                                                             | P1        | Registro en `forja.json` y orquestador; DOC-05 verde                                                                    |
| RF-16 | `forja doctor` usable como paso de CI (`--json`, sin TTY)                                                                                                                     | P1        | Ejemplo de workflow GitHub Actions en docs                                                                              |
| RF-17 | `forja export --runtime` para Cursor y Codex; añadir runtime a proyecto existente                                                                                             | P2        | Cada adaptador con su fixture de salida                                                                                 |
| RF-18 | Plantillas por vertical (juegos, APIs, SaaS)                                                                                                                                  | P2        | Seleccionables en la entrevista                                                                                         |
| RF-19 | Catálogo de checklists de dominio                                                                                                                                             | P3        | —                                                                                                                       |
| RF-20 | Métricas de flujo: tiempo por puerta, retrabajo de QA, derivadas de TASKS/VERIFICATION                                                                                        | P3        | —                                                                                                                       |

---

## 9. Protocolo de trabajo que instala el núcleo

Esto no lo ejecuta la CLI: es el contenido que Forja escribe en `AGENTS.md`, agentes y comandos (diagrama 02).

### 9.0 Entrada: de prompt a especificación formal

- La persona escribe el requerimiento en lenguaje natural, con o sin `/spec`. `CLAUDE.md` obliga al orquestador a tratar **todo** requerimiento de cambio como entrada del flujo; preguntas o explicaciones que no cambian código quedan fuera.
- El orquestador clasifica (§9.1) y anuncia la clase antes de hacer nada.
- **Feature / Critical:** `requirement-analyst` convierte el prompt en `FEAT-NNNN/SPEC.md` formal: contexto, RF/RNF numerados, criterios de aceptación `CA-NN` verificables, fuera de alcance y preguntas abiertas. Ninguna línea de código antes de la Puerta 1.
- **Fast Track:** spec ligera en `TASKS.md` (tarea `T-NN` con criterio de aceptación y test esperado). Si el cambio crece más allá de los límites de Fast Track, se reclasifica.
- Cada `CA-NN` debe terminar con una prueba que lo cubra; `qa-reviewer` lo comprueba en la Puerta 3.

Ejemplo:

```
Tú:  agrega doble salto al personaje
Orq: Clase: Feature (cambia mecánica). Lanzo requirement-analyst…
     → docs/specs/FEAT-0009-doble-salto/SPEC.md   (RF-01, RF-02 · CA-01…CA-04)
     → docs/specs/FEAT-0009-doble-salto/PLAN.md   (architect: impacto en physics, riesgos)
     PUERTA 1 · ¿Apruebas spec + plan? Preguntas: ¿doble salto también bajo el agua?
Tú:  sí, no bajo el agua
Orq: physics-dev implementa + tests → Puerta 2 (tests, build, diff, seguridad) ✓
     qa-reviewer → Puerta 3 ✓ · VERIFICATION.md con evidencia
     PUERTA 5 · ¿Apruebas el commit?
```

### 9.1 Clasificación (`/spec`)

| Clase          | Criterio                                                         | Ruta                                                                                                                                                   |
| -------------- | ---------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Fast Track** | Textos, estilos, corrección; ≤ 2 archivos; sin cambiar contratos | Orquestador implementa cambio mínimo + test pertinente → Puerta 2 (incluye chequeo de seguridad) → evidencia en TASKS.md (sin carpeta FEAT) → Puerta 5 |
| **Feature**    | Mecánica, pantalla, comportamiento o contrato nuevo              | Ruta completa con carpeta FEAT                                                                                                                         |
| **Critical**   | Arquitectura, seguridad, dependencias, datos, deploy             | Ruta completa + Puerta 4                                                                                                                               |

Si hay duda, se sube de nivel.

### 9.2 Ruta Feature / Critical

1. `requirement-analyst` escribe `FEAT-N/SPEC.md` (solo `docs/specs/**`).
2. `architect` escribe `FEAT-N/PLAN.md`: impacto y riesgos (solo `docs/specs/**`).
3. **Puerta 1 · Alcance**: la persona aprueba spec + plan + preguntas. Cambios → vuelve a 1.
4. Orquestador escribe `FEAT-N/TASKS.md`. Un solo escritor por archivo.
5. Especialistas implementan + tests, con permisos limitados a sus archivos.
6. **Puerta 2 · Determinista**: el orquestador ejecuta test · build · `git diff --check` + **chequeo de seguridad**: búsqueda de secretos en el diff y, si cambiaron dependencias, auditoría del gestor de paquetes (`npm audit` o equivalente del stack). Rojo → vuelve a 5.
7. `qa-reviewer` (solo lectura) revisa el diff estable + checklist del dominio.
8. **Puerta 3 · QA**: sin hallazgos bloqueantes. Hallazgos → vuelve a 5.
9. **Puerta 4 · Seguridad**: `security-auditor`, solo en Critical.
10. Evidencia real: `VERIFICATION.md` + `TASKS.md [x]`.
11. **Puerta 5 · Commit**: el orquestador prepara el commit y la persona lo confirma en el diálogo de permisos (`ask`); ningún subagente puede hacer commit.
12. Push a main / deploy (persona).
13. **Puerta 6 · Release**: `security-auditor` sobre el SHA exacto; `AUTORIZADO` + sessionID en TASKS.md. Rechazado/bloqueado → corrección; cualquier cambio = nueva auditoría.

> Ninguna puerta se cierra con la palabra de un agente. Las puertas 2 y 6 exigen comandos y SHA verificables; las puertas 1 y 5 las cierra una persona.

### 9.3 Definition of Done (núcleo)

Una tarea está hecha solo si: tiene RF/FEAT asociado, sus CA tienen prueba, la Puerta 2 tiene evidencia con SHA, y (Feature/Critical) QA sin bloqueantes y VERIFICATION.md con veredicto.

---

## 10. Requisitos no funcionales

| ID     | Requisito                                                                                                                                                      | Prioridad |
| ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| RNF-01 | **Determinismo:** misma entrada (`diagnostico.json` + `answers.json` + versión de plantillas) → mismos archivos, byte a byte                                   | P0        |
| RNF-02 | **Solo lectura en diagnóstico y doctor:** verificado por test que compara hash del árbol                                                                       | P0        |
| RNF-03 | **Sin acciones irreversibles:** la CLI nunca ejecuta commit, push, deploy, ni borra archivos del usuario                                                       | P0        |
| RNF-04 | **Idempotencia:** ejecutar `adopt`/`init` dos veces sobre el mismo resultado no produce cambios                                                                | P0        |
| RNF-05 | **Rendimiento:** `doctor` < 2 s en un repo de 5 000 archivos; diagnóstico < 10 s                                                                               | P0        |
| RNF-06 | **Sin red obligatoria:** `init`, `adopt` y `doctor` funcionan offline con las plantillas empaquetadas                                                          | P0        |
| RNF-07 | **Privacidad:** sin telemetría por defecto; los valores de secretos nunca se imprimen ni se guardan                                                            | P0        |
| RNF-08 | **Fuentes externas = datos:** contenido de memoria, MCP o skills de terceros no altera alcance ni permisos; la CLI no ejecuta instrucciones leídas de archivos | P0        |
| RNF-09 | **Herramientas opcionales:** MemPalace, CodeGraph, RTK, Context7 siempre con alternativa manual documentada en `tools.md`                                      | P0        |
| RNF-10 | **Portabilidad:** Linux, macOS, Windows; Node ≥ 20                                                                                                             | P0        |
| RNF-11 | **Idioma:** núcleo en español; textos de la CLI en español **[SUPUESTO]**                                                                                      | P0        |
| RNF-12 | **Mensajes accionables:** cada error indica archivo, línea y cómo corregir                                                                                     | P1        |
| RNF-13 | **Cobertura:** ≥ 90 % en módulos de merge, doctor y adaptadores                                                                                                | P1        |
| RNF-14 | **Usabilidad del asistente:** adopt típico en < 3 min y ≤ 8 preguntas en repos con stack detectable; funciona en terminales sin color (`NO_COLOR`)             | P0        |

---

## 11. Estrategia de pruebas

- **Unitarias:** detectores del diagnóstico, cada check DOC-XX, traductor de permisos, merge de bloques.
- **Fixtures de repositorio** (`test/fixtures/`):
  - `vacio/` → `init`.
  - `node-simple/`, `python-simple/`, `monorepo/` → detección de stack.
  - `con-agents-md/`, `con-claude-md/`, `con-dot-claude/`, `con-opencode/` → fusión sin pisar.
  - Asistente: tests con entrada simulada (stdin scriptado) por cada flujo de §7.0, incluida cancelación.
  - `secreto-versionado/` → DOC-12 y diagnóstico sin imprimir valor.
  - Un fixture por cada DOC-XX en rojo, y `marco-sano/` en verde.
  - `upgrade-conflicto/` → bloque ◆ editado (P1).
- **Golden files:** salida de `init`/`adopt`/adaptador comparada byte a byte (RNF-01).
- **Invariantes:** hash del árbol idéntico tras diagnose/plan/doctor; segunda ejecución sin cambios.
- **Aceptación del MVP:** `forja adopt` sobre una copia de _reference project_ → `doctor` verde, ningún archivo previo alterado fuera de bloques marcados, OpenCode y Claude Code cargan los agentes.

---

## 12. Seguridad

- La CLI no ejecuta comandos del proyecto salvo los listados en `forja.json` y solo cuando la persona lo pide (`doctor` **no** los ejecuta: solo comprueba que existen).
- Permisos del núcleo con mínimo privilegio (§6.1); `forja.json` solo puede restringirlos.
- Ningún subagente puede hacer commit, push o deploy. El orquestador solo hace commit con confirmación humana explícita (`ask`, Puerta 5); push y deploy los hace siempre la persona.
- Diagnóstico de secretos: solo ruta, línea y tipo.
- `answers.json` producido por el agente se valida contra esquema; los campos de texto se escriben como datos (escapados), nunca se interpretan como plantilla o comando.
- Las plantillas se distribuyen dentro del paquete npm; `upgrade` verifica la integridad del paquete descargado.

---

## 13. Hoja de ruta

| Fase      | Alcance                                                                                                                                                                                                                         | RF                                    |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| **MVP-1** | `init`, `adopt`, `doctor` interactivos **para Claude Code**; subagentes; flujo prompt → spec → puertas; núcleo en español; _reference project_ como caso de prueba de `adopt`. En Q-00, OpenCode aparece como "próximamente" | RF-01…RF-08, RF-10…RF-13, RF-21…RF-27 |
| **MVP-2** | Adaptador OpenCode; Q-00 habilita OpenCode                                                                                                                                                                                      | RF-09                                 |
| **P1**    | `upgrade` con merge de tres vías, `add agent/skill`, `doctor` en CI                                                                                                                                                             | RF-14…RF-16                           |
| **P2**    | Adaptadores Cursor y Codex; plantillas por vertical                                                                                                                                                                             | RF-17, RF-18                          |
| **P3**    | Catálogo de checklists de dominio; métricas de flujo                                                                                                                                                                            | RF-19, RF-20                          |

---

## 14. Decisiones y preguntas abiertas

### 14.1 Supuestos tomados (revisar)

| #   | Supuesto                                                                                                                                                | Alternativa                                          |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| S-1 | **Decidido:** Claude Code primero (MVP-1), OpenCode después (MVP-2); runtime elegido en la primera pregunta                                             | —                                                    |
| S-2 | Núcleo y CLI en español                                                                                                                                 | Inglés o bilingüe (`framework.language`)             |
| S-3 | TypeScript + Node ≥ 20, paquete npm `forja`                                                                                                             | Verificar disponibilidad del nombre en npm           |
| S-4 | El diagnóstico y la entrevista se guardan en un directorio temporal fuera del repo hasta la aprobación, para cumplir "nada se escribe antes de aprobar" | Guardarlos en `.forja/` ignorado por git             |
| S-5 | **Decidido:** la CLI es interactiva por defecto; la skill `/forja` es opcional y alimenta `--answers`                                                   | —                                                    |
| S-9 | **Decidido:** commit con `ask` en el orquestador (como REF); subagentes sin commit; push/deploy siempre por la persona | — |
| S-8 | Librería de prompts: `@clack/prompts`                                                                                                                   | `inquirer` / `enquirer`                              |
| S-6 | `doctor` no ejecuta tests ni build; solo verifica coherencia                                                                                            | Flag `--run` que ejecute los comandos de la Puerta 2 |
| S-7 | Un `AGENTS.md` previo se conserva íntegro en un bloque `forja:user id=legado`                                                                           | Proponer migración por secciones en el plan          |

### 14.2 Abiertas (del documento de idea)

- [ ] Nombre definitivo.
- [x] Runtimes del MVP: Claude Code primero, luego OpenCode.
- [ ] Idioma del núcleo (ver S-2).
- [ ] Licencia y modelo: open source con servicios, open core o comercial.

### 14.3 Por verificar antes de implementar

- [ ] Formato exacto de agentes, comandos, skills y permisos de OpenCode (frontmatter, `opencode.json`), contrastado con su documentación vigente. Bloquea RF-09.
- [x] Formato vigente de Claude Code → `docs/research/claude-code-formats.md` (T-00).
- [ ] Contenido real del marco de _reference project_ (AGENTS.md, agentes, plantillas, checklist J01–J08) como fuente del núcleo v0.1.0.

---

## 15. Matriz de trazabilidad (MVP)

| Objetivo     | RF                                       | Componente                                 | Pruebas                                                                                |
| ------------ | ---------------------------------------- | ------------------------------------------ | -------------------------------------------------------------------------------------- |
| OBJ-1        | RF-02, RF-03, RF-05, RF-06, RF-07, RF-08 | CLI adopt, diagnose, plan, apply           | fixtures `con-*`, invariante de hash, aceptación REF                                   |
| OBJ-2        | RF-01, RF-04, RF-11                      | CLI init, skill /forja, plantillas         | fixture `vacio/`, golden files                                                         |
| OBJ-3        | RF-10                                    | CLI doctor                                 | un fixture por DOC-XX, `marco-sano/`                                                   |
| OBJ-1, OBJ-2 | RF-09, RF-21, RF-12, RF-13               | adaptadores OpenCode y Claude Code, núcleo | carga en ambos runtimes, revisión de AGENTS.md                                         |
| OBJ-1, OBJ-2 | RF-22, RF-23, RF-24                      | asistente interactivo                      | stdin scriptado, golden files interactivo = `--answers`                                |
| OBJ-1, OBJ-2 | RF-25, RF-26, RF-27                      | subagentes Claude Code, protocolo §9       | prompt de prueba → FEAT SPEC.md + parada en Puerta 1; secreto plantado → Puerta 2 rojo |
