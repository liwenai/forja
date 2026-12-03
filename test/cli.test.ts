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
  it("--version prints the version and exits with 0", async () => {
    const io = capture();
    expect(await main(["--version"], io)).toBe(ExitCode.Ok);
    expect(io.stdout.trim()).toBe(VERSION);
  });

  it("--help lists init, adopt and doctor", async () => {
    const io = capture();
    expect(await main(["--help"], io)).toBe(ExitCode.Ok);
    for (const cmd of ["init", "adopt", "doctor"]) {
      expect(io.stdout).toContain(cmd);
    }
  });

  it("unknown command exits with code 2", async () => {
    const io = capture();
    expect(await main(["nothing"], io)).toBe(ExitCode.Usage);
  });
});

describe("forja diagnose", () => {
  it("prints the Detected block and exits with 0", async () => {
    const io = capture();
    expect(await main(["diagnose", "."], io)).toBe(ExitCode.Ok);
    expect(io.stdout).toContain("Detected");
    expect(io.stdout).toContain("typescript");
  });

  it("--json produces a parseable diagnosis", async () => {
    const io = capture();
    expect(await main(["diagnose", ".", "--json"], io)).toBe(ExitCode.Ok);
    expect(JSON.parse(io.stdout).diagnosisVersion).toBe(1);
  });

  it("missing path exits with code 2", async () => {
    const io = capture();
    expect(await main(["diagnose", "/does/not/exist/forja"], io)).toBe(
      ExitCode.Usage,
    );
  });
});
