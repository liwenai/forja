# Formatos de Claude Code (T-00)

> Consultado: 2026-12-02 · Docs con referencias hasta ~v2.1.335. Verificar versión instalada para campos con "Requires vX".
> Fuentes: https://code.claude.com/docs/en/sub-agents · /hooks · /settings · /permissions · /skills · /memory

## 1. Subagentes — `.claude/agents/<nombre>.md`

```markdown
---

name: qa-reviewer
description: Revisa el diff estable contra la checklist del dominio. Usar en la Puerta 3.
tools: Read, Glob, Grep, Bash
model: inherit
hooks:
PreToolUse: - matcher: "Edit|Write"
hooks: - type: command
command: "node ${CLAUDE_PROJECT_DIR}/.claude/hooks/forja-guard.mjs"
---

Instrucciones del rol…
```

- Obligatorios: `name`, `description`. Campos desconocidos se ignoran en silencio (→ `doctor` debe validarlos).
- Otros campos útiles: `disallowedTools`, `permissionMode`, `maxTurns`, `skills`, `mcpServers`, `hooks`, `isolation: worktree`, `color`.
- `tools` omitido = hereda todo. **Siempre declararlo.**
- **Los subagentes pueden lanzar subagentes** (hasta 3 niveles). Para impedirlo: no incluir `Agent` en `tools` o ponerlo en `disallowedTools`.
- Hooks en frontmatter: activos solo mientras corre ese subagente; requieren confianza en el workspace.

## 2. Comandos y skills

- "Custom commands have been merged into skills." `.claude/commands/<n>.md` sigue funcionando.
- **Decisión:** generar `/spec`, `/feature`, `/qa`, `/check`, `/review-diff`, `/docs` como skills invocables: `.claude/skills/<n>/SKILL.md`.
- Campos: `name`, `description`, `when_to_use`, `argument-hint`, `arguments`, `disable-model-invocation`, `user-invocable`, `allowed-tools`, `disallowed-tools`, `model`, `context: fork`, `agent`, `hooks`, `paths`.
- Argumentos: `$ARGUMENTS`, `$0…$N`, `$nombre`.
- La primera línea debe ser `---`; si el YAML falla, la skill carga sin campos (→ `doctor` lo valida).

## 3. Permisos — `.claude/settings.json`

```json
{
  "permissions": {
    "allow": ["Bash(npm test)", "Bash(npm run build)"],
    "deny": [
      "Bash(git commit *)",
      "Bash(git push *)",
      "Read(./.env)",
      "Read(./.env.*)"
    ]
  }
}
```

- Orden: deny → ask → allow; primer match gana. Un allow no anula un deny.
- `Bash(x)` exacto; `Bash(x *)` = `Bash(x:*)`. Comandos compuestos se separan y cada parte debe estar permitida.
- **Límite:** `Bash(git push *)` no coincide con `git -C . push`. Los deny de Bash no son barrera dura → el hook también inspecciona Bash.
- Rutas estilo gitignore: `/ruta` = relativa a la raíz del proyecto; `ruta` = relativa al directorio actual; `Edit(**/src/**)` cualquier profundidad.
- `Write` se controla con reglas `Edit(...)`.
- `defaultMode` `auto`/`bypassPermissions` no aplican desde settings de proyecto.
- Los permisos de `settings.json` son **globales a la sesión**, no por subagente. Lo por-rol va en `tools` del subagente + hook.

## 4. Hooks

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Edit|Write|NotebookEdit|Bash",
        "hooks": [
          {
            "type": "command",
            "command": "node ${CLAUDE_PROJECT_DIR}/.claude/hooks/forja-guard.mjs"
          }
        ]
      }
    ]
  }
}
```

- Entrada por stdin (JSON): `session_id`, `cwd`, `hook_event_name`, `tool_name`, `tool_input`, `tool_use_id`, y **`agent_id` / `agent_type`** cuando corre dentro de un subagente (`agent_type` = `name` del subagente).
- Bloquear: `exit 2` con motivo en stderr, **o** `exit 0` con
  `{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny","permissionDecisionReason":"…"}}`. No ambos.
- Campo `if` con sintaxis de reglas de permiso para filtrar.

## 5. CLAUDE.md

- `@ruta` importa archivos (relativo al archivo que importa, máx. 4 saltos).
- Claude Code lee `AGENTS.md` de forma nativa (v2.1.277+) solo si no hay `CLAUDE.md`. Patrón recomendado: `CLAUDE.md` con `@AGENTS.md` en la primera línea.

## Impacto en el SPEC

| SPEC v0.3 decía                                                          | Realidad                                               | Cambio                                                                                                                                                                            |
| ------------------------------------------------------------------------ | ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Un subagente no puede lanzar subagentes → orquestador = sesión principal | Sí pueden (3 niveles)                                  | Orquestador sigue siendo la sesión principal, por otro motivo: las puertas 1 y 5 necesitan a la persona en la conversación. Todos los subagentes generados sin `Agent` en `tools` |
| Comandos en `.claude/commands/`                                          | Fusionados en skills                                   | Generar como `.claude/skills/<n>/SKILL.md`                                                                                                                                        |
| Hook sin forma de saber qué subagente escribe                            | `agent_type` en la entrada                             | `forja-guard.mjs` aplica patrones por rol con `agent_type`; sin `agent_type` = orquestador                                                                                        |
| Deny de commit/push en settings basta                                    | Se esquiva con `git -C . push`                         | El guard también inspecciona `Bash` y bloquea commit/push/deploy en cualquier forma                                                                                               |
| —                                                                        | Campos desconocidos y YAML roto se ignoran en silencio | `doctor` valida frontmatter de subagentes y skills (DOC-13)                                                                                                                       |
