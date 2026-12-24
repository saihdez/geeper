/**
 * Fija lo que arma vistaProyecto con un proyecto que ya tiene versión (escenas, grupos de subtítulos,
 * pistas libres, música, voces), para poder reorganizar el código sin cambiar la vista.
 * Si cambia a propósito, actualiza la captura con `vitest -u`.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pista } from "@/lib/esquema";
import { proyectoDePrueba } from "./fixtures";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-vista-completa-"));
process.env.GEEPER_DATA = dir;
process.env.GEEPER_DB = path.join(dir, "prueba.db");

type Vista = typeof import("@/lib/vista");
let vista: Vista;

beforeAll(async () => {
  execFileSync(path.join(process.cwd(), "node_modules", ".bin", "prisma"), ["db", "push"], { env: process.env, stdio: "ignore" });
  vista = await import("@/lib/vista");
  const { db } = await import("@/lib/db");
  const p = proyectoDePrueba();
  p.escenas.e01!.palabras[1]!.confianza = 0.2;
  p.escenas.e01!.recortes = [{ inicio: 0.5, fin: 0.9, motivo: "palabras" }];
  pista(p, "visual").clips[0]!.velocidad = 1.5;
  p.assets.musica = { ...p.assets.voz!, id: "musica", ruta: "assets/musica.mp3", duracion: 20 };
  p.pistas.push({ id: "musica", tipo: "audio", clips: [{ id: "m1", asset: "musica", rango: { inicio: 2, duracion: 9 }, volumen: 0.2 }] });
  p.pistas.push({ id: "capa", tipo: "video", clips: [{ id: "c1", asset: "clip-01", rango: { inicio: 0, duracion: 2 }, inicio: 2, velocidad: 2, opacidad: 0.5 }] });
  p.marcadores = [{ id: "k1", tiempo: 1, nombre: "pulso", tipo: "pulso" }];
  p.textos = [{ id: "t1", texto: "Hola", inicio: 1, duracion: 2, estilo: "titulo", posicion: "centro" }];
  const fecha = new Date("2026-01-01T00:00:00Z");
  await db.proyecto.create({ data: { id: "p1", slug: "p1", nombre: "p", tema: "t", formato: "9:16", plantilla: "gta-vi-shorts", versionActual: 1, creado: fecha, actualizado: fecha } });
  await db.proyecto.create({ data: { id: "p0", slug: "p0", nombre: "sin versión", tema: "t", formato: "9:16", plantilla: "x", creado: fecha, actualizado: fecha } });
  await db.version.create({ data: { proyectoId: "p1", numero: 1, nota: "n", hash: "h", json: JSON.stringify(p), creado: fecha } });
}, 60_000);

afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

describe("vistaProyecto de un proyecto con versión", () => {
  it("la vista completa no cambia", async () => {
    const v = await vista.vistaProyecto("p1");
    expect(v).toMatchSnapshot();
  });

  it("sin versión no hay escenas ni extras; sin proyecto, null", async () => {
    const v = await vista.vistaProyecto("p0");
    expect(v).toMatchObject({ p: null, escenas: [], total: 0, extras: null, subtitulosRapidos: null, voces: null, carasPendientes: false });
    expect(await vista.vistaProyecto("nada")).toBeNull();
  });
});
