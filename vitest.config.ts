import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
    coverage: {
      provider: "v8",
      include: ["src/**"],
      // Fuera del árbol que hashean los tests de solo lectura (hashTree omite node_modules).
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
