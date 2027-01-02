import { defineConfig } from "prisma/config";
import { closeSync, openSync } from "node:fs";
import { rutaBaseDatos } from "./src/lib/rutas";

const archivo = rutaBaseDatos();
// En una instalación nueva, Prisma 7 puede fallar al inspeccionar un SQLite inexistente.
// Sólo inicializarlo en db push. Abrir en modo append preserva las bases existentes.
if (process.argv.includes("db") && process.argv.includes("push")) {
  closeSync(openSync(archivo, "a", 0o600));
}

export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: { url: `file:${archivo}` },
});
