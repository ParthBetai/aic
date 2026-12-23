import { defineConfig } from "vitest/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(dirname, "./src"),
    },
  },
  test: {
    environment: "node",
    testTimeout: 20000,
    hookTimeout: 60000,
    maxWorkers: 4,
    projects: [
      { extends: true, test: { name: "unit", include: ["tests/unit/**/*.test.ts"] } },
      {
        extends: true,
        test: {
          name: "db",
          include: ["tests/db/**/*.test.ts"],
          pool: "forks",
          globalSetup: ["tests/support/db-global-setup.ts"],
          setupFiles: ["tests/support/db-file-setup.ts"],
        },
      },
    ],
  },
});
