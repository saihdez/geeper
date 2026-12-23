import { defineConfig } from "vitest/config";
import path from "node:path";

// Lanzadas desde la app de escritorio (ShadyAI), las pruebas heredan sus rutas y sus datos reales: se quitan.
// Fuera de ella, las GEEPER_* que ponga quien las corre se respetan.
const PEDIDAS = new Set(["GEEPER_PRUEBAS_REALES", "GEEPER_PROBAR_DSH"]);
if (process.env.GEEPER_ESCRITORIO === "1") {
  for (const k of Object.keys(process.env)) if (k.startsWith("GEEPER_") && !PEDIDAS.has(k)) delete process.env[k];
}

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    include: ["tests/**/*.test.ts"], setupFiles: ["tests/ayudas/idioma.ts"], testTimeout: 60_000, pool: "forks",
    // Sin URL ni secreto (vacíos ganan a .env.local), un worker de prueba no le escribe a la consola Dimerso real.
    env: { GEEPER_NUBE: "0", GEEPER_CONSOLA_URL: "", GEEPER_CONSOLA_SECRETO: "" },
  },
});
