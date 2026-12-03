import { describe, expect, it } from "vitest";
import { ExitCode } from "../src/core/exit-codes.js";
import { type Io, main } from "../src/main.js";
import { VERSION } from "../src/version.js";

function capture(): Io & { stdout: string; stderr: string } {
  const io = {
    stdout: "",
    stderr: "",
    out: (t: string) => {
      io.stdout += t;
    },
    err: (t: string) => {
      io.stderr += t;
    },
  };
  return io;
}

describe("cli", () => {
  it("--version imprime la versión y sale con 0", async () => {
    const io = capture();
    expect(await main(["--version"], io)).toBe(ExitCode.Ok);
    expect(io.stdout.trim()).toBe(VERSION);
  });

  it("--help lista init, adopt y doctor", async () => {
    const io = capture();
    expect(await main(["--help"], io)).toBe(ExitCode.Ok);
    for (const cmd of ["init", "adopt", "doctor"]) {
      expect(io.stdout).toContain(cmd);
    }
  });

  it("comando desconocido sale con código 2", async () => {
    const io = capture();
    expect(await main(["no-existe"], io)).toBe(ExitCode.Usage);
  });

  it("comandos aún no implementados salen con código 2", async () => {
    const io = capture();
    expect(await main(["doctor"], io)).toBe(ExitCode.Usage);
    expect(io.stderr).toContain("aún no implementado");
  });
});

describe("forja diagnose", () => {
  it("imprime el bloque Detectado y sale con 0", async () => {
    const io = capture();
    expect(await main(["diagnose", "."], io)).toBe(ExitCode.Ok);
    expect(io.stdout).toContain("Detectado");
    expect(io.stdout).toContain("typescript");
  });

  it("--json produce un diagnóstico parseable", async () => {
    const io = capture();
    expect(await main(["diagnose", ".", "--json"], io)).toBe(ExitCode.Ok);
    expect(JSON.parse(io.stdout).diagnosticoVersion).toBe(1);
  });

  it("ruta inexistente sale con código 2", async () => {
    const io = capture();
    expect(await main(["diagnose", "/no/existe/forja"], io)).toBe(
      ExitCode.Usage,
    );
  });
});
