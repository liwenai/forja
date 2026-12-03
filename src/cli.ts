#!/usr/bin/env node
import { main } from "./main.js";

// Salida cortada por el consumidor (p. ej. `forja … | head`): terminar en silencio.
for (const stream of [process.stdout, process.stderr]) {
  stream.on("error", (e: NodeJS.ErrnoException) => {
    if (e.code === "EPIPE") process.exit(process.exitCode ?? 0);
    throw e;
  });
}

process.exitCode = await main(process.argv.slice(2));
