# Forja

Forja instala y mantiene en tu repositorio un marco de **desarrollo agéntico gobernado** para Claude Code:

- Tu pedido se convierte en una **spec formal** antes de escribir código.
- Hay **subagentes** con permisos mínimos.
- Cada cambio pasa por **6 puertas de calidad** con **evidencia verificable**.

```text
Tú:  agrega doble salto al personaje
     → Clase: Feature
     → requirement-analyst escribe docs/specs/FEAT-0001-doble-salto/SPEC.md (RF, CA)
     → architect escribe PLAN.md
     → PUERTA 1: ¿apruebas spec y plan?          (no hay código todavía)
     → physics-dev implementa y prueba solo sus archivos
     → PUERTA 2: tests, build, diff y chequeo de seguridad
     → PUERTA 3: qa-reviewer revisa el diff
     → PUERTA 5: ¿apruebas el commit?            (push y deploy los haces tú)
```

> Estado: MVP-1 (Claude Code). OpenCode llega en MVP-2. Paquete npm: `forjacli`; comando: `forja`.

## Qué deja en tu repo

| Archivo | Para qué |
|---|---|
| `AGENTS.md`, `CLAUDE.md` | Protocolo del proyecto. La sesión principal de Claude Code actúa como orquestador. |
| `.claude/agents/` | `requirement-analyst`, `architect`, `qa-reviewer`, `security-auditor` y los especialistas que elijas. Cada uno tiene solo las herramientas que necesita y ninguno puede lanzar otros subagentes. |
| `.claude/skills/` | `/spec`, `/feature`, `/qa`, `/check`, `/review-diff`, `/docs` (con Context7) y la checklist de QA de tu dominio. |
| `.claude/settings.json` | Permisos derivados de tus comandos. El commit pide confirmación; push, publish y deploy están prohibidos. |
| `.claude/hooks/forja-guard.mjs` | La barrera real: cada subagente solo escribe sus archivos y solo ejecuta sus comandos. |
| `.forja/bin/check-security.mjs` | Puerta 2: busca secretos en el diff y audita dependencias si cambiaron. |
| `.mcp.json` | Context7, CodeGraph y MemPalace, si los eliges. |
| `forja.json` | La fuente de verdad: roles, permisos, comandos y herramientas. |
| `SPEC.md`, `TASKS.md`, `docs/` | Solo se crean si no existen. Lo tuyo no se pisa. |

Forja **nunca hace commit**. Escribe en una rama `forja/adopt` y te deja revisar con `git diff`.

## Instalación

Requiere Node.js ≥ 20 y git.

```bash
npm install -g forjacli   # instala el comando `forja`
# o sin instalar:
npx forjacli
```

> El paquete se llama `forjacli`. No uses `npx forja`: el paquete `forja` de npm pertenece a otro proyecto.

Desde el código fuente: `git clone https://github.com/galvarado/forja.git && cd forja && npm install && npm pack && npm install -g ./forjacli-0.1.0.tgz`.

## Uso

```bash
forja                # asistente: decide entre proyecto nuevo o adoptar el existente
forja adopt          # adopta el marco en un proyecto con código
forja init           # proyecto nuevo en un directorio vacío
forja diagnose       # qué detecta Forja, sin escribir nada
forja doctor         # revisa la coherencia del marco (13 puntos de control)
```

**Cómo funciona el asistente:**

1. Primero pregunta si el setup es para Claude Code u OpenCode.
2. Muestra lo que detectó (stack, comandos, CI) y solo pregunta lo que falta.
3. Sugiere especialistas según tus carpetas y te enseña el plan: qué se crea, qué se fusiona y qué se respeta.
4. Puedes ver el diff y editar tus respuestas. Nada se escribe hasta que lo apruebas.
5. Después de aprobar, abre Claude Code en el proyecto y **acepta la confianza de la carpeta**. Sin ella, Claude Code ignora los permisos `allow` y los servidores MCP pre-aprobados (el guard y los `deny` sí se aplican). Luego escribe tu primer requerimiento, con o sin `/spec`.

**Sin terminal interactiva (CI o scripts):**

```bash
forja adopt --answers respuestas.json                 # muestra el plan y su hash
forja adopt --answers respuestas.json --approve <hash> # escribe solo si el plan no cambió
forja doctor --json                                    # exit 0 en verde, 1 en rojo
```

Campos mínimos de `respuestas.json`: `answersVersion` (1), `runtime` (`claude-code`), `mode` (`adopt` o `init`) y `domain`. El esquema completo está en [`schema/answers.schema.json`](schema/answers.schema.json).

## Herramientas opcionales

Ninguna es obligatoria y todas tienen alternativa manual. El asistente detecta las que tienes instaladas y las preselecciona.

| Herramienta | Qué configura Forja | Qué haces tú | Sin ella |
|---|---|---|---|
| Context7 | Servidor MCP remoto. Lo usan `architect`, `security-auditor`, los especialistas y `/docs`. | Nada. | Documentación oficial o local. |
| CodeGraph | Servidor MCP `codegraph serve --mcp`, en modo lectura para todos los subagentes. | `codegraph init` y añadir `.codegraph/` a `.gitignore`. | `grep`, `glob` y lecturas dirigidas. |
| MemPalace | Servidor MCP `mempalace-mcp`. Buscar está permitido; guardar pide confirmación. | `mempalace init`. | Leer `SPEC.md`, `TASKS.md` y la documentación. |
| RTK | Permite `rtk test`, `rtk err` y `rtk git …` sobre tus comandos permitidos. | Instalar `rtk`. | Los comandos originales. |

`forja-guard` evalúa siempre el comando real que hay detrás de RTK: `rtk git push` está tan prohibido como `git push`.

## Seguridad

- **Subagentes:** nunca hacen commit, push ni deploy. El orquestador prepara el commit y Claude Code te pide confirmación.
- **El guard** bloquea en cualquier forma:
  - push y despliegue, también `git -C . push` o `timeout 5 git push`;
  - `reset --hard`, `rm -rf` y `audit fix --force`;
  - escrituras en `.git`, `forja.json` y la propia configuración del marco.
- **`diagnose` y `doctor`** solo leen.
- **Secretos:** solo se informan como archivo, línea y tipo, nunca el valor.

## Desarrollo

```bash
npm install
npm run lint && npm run typecheck && npm test
npm run coverage   # umbral ≥ 90 % en merge, doctor y adaptadores
npm run build && node dist/cli.js --help
```

La especificación está en [SPEC.md](SPEC.md) y el plan en [TASKS.md](TASKS.md). Las pruebas con Claude Code real están en [docs/research/prueba-flujo.md](docs/research/prueba-flujo.md) y [docs/research/aceptacion-reference.md](docs/research/aceptacion-reference.md).

## Licencia

[MIT](LICENSE)
