import Database from "better-sqlite3";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, expect, it } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-migracion-"));
process.env.GEEPER_DATA = dir;
process.env.GEEPER_DB = path.join(dir, "temporal.db");
afterAll(async () => {
  await (await import("@/lib/db")).db.$disconnect();
  fs.rmSync(dir, { recursive: true, force: true });
});

it("actualiza dos veces una base anterior y conserva proyecto e historial de publicación", async () => {
  const { completarColumnas } = await import("@/lib/db");
  const archivo = path.join(dir, "campanas.db");
  const b = new Database(archivo);
  b.exec(`CREATE TABLE Proyecto(id TEXT PRIMARY KEY, versionActual INTEGER);
    CREATE TABLE Publicacion(id TEXT PRIMARY KEY, proyectoId TEXT, estado TEXT);
    INSERT INTO Proyecto VALUES('viejo', 7);
    INSERT INTO Publicacion VALUES('pub', 'viejo', 'publicada');`);
  b.close();
  expect(completarColumnas(archivo)).toEqual(expect.arrayContaining([
    "Proyecto.negocioId", "Proyecto.productoNegocio", "Publicacion.negocioId", "Publicacion.productoNegocio",
    "Publicacion.campanaId", "Publicacion.entradaId", "Publicacion.prevista",
  ]));
  expect(completarColumnas(archivo)).toEqual([]);
  const c = new Database(archivo, { readonly: true });
  expect(c.prepare("SELECT p.versionActual, p.negocioId, r.estado, r.entradaId FROM Publicacion r JOIN Proyecto p ON p.id = r.proyectoId").get())
    .toEqual({ versionActual: 7, negocioId: null, estado: "publicada", entradaId: null });
  c.close();
});
