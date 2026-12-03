import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
    // Integration tests create git repos and adopt the framework: on Windows with coverage they take over 5 s.
    testTimeout: 30_000,
    coverage: {
      provider: "v8",
      include: ["src/**"],
      // Outside the tree hashed by the read-only tests (hashTree skips node_modules).
      reportsDirectory: "node_modules/.cache/coverage",
      reporter: ["text-summary", "text"],
      // RNF-13: ≥ 90 % en merge, doctor y adaptadores.
      thresholds: {
        "src/merge/**": { statements: 90, lines: 90 },
        "src/doctor/**": { statements: 90, lines: 90 },
        "src/adapters/**": { statements: 90, lines: 90 },
      },
    },
  },
});
