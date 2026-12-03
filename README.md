# forja

Instala y mantiene un marco de desarrollo agéntico gobernado: specs antes que código, subagentes con permisos mínimos, puertas de calidad y evidencia verificable.

> Estado: en desarrollo (MVP-1, Claude Code). Ver [SPEC.md](SPEC.md) y [TASKS.md](TASKS.md).

## Desarrollo

```bash
npm install
npm run lint && npm run typecheck && npm test
npm run build && node dist/cli.js --help
```

Requiere Node.js ≥ 20.
