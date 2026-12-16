import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: { include: ["tests/**/*.test.ts"], setupFiles: ["tests/ayudas/idioma.ts"], testTimeout: 60_000, pool: "forks", env: { GEEPER_NUBE: "0" } },
});
