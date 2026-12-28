/** Con qué sonidos nace un video nuevo, y cuándo Geeper aprende a no ponerlos. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import type { Proyecto } from "@/lib/esquema";
import { PISTA_AUTO } from "@/lib/diseno-sonido";
import { conSonidosDeInicio, quitarSonidosSolos } from "@/lib/sonidos-auto";
import { proyectoDePrueba } from "./fixtures";

const m = vi.hoisted(() => ({ previos: [] as unknown[], buscar: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { proyecto: { findMany: m.buscar } } }));
vi.mock("@/lib/almacen", async (original) => ({ ...(await original<object>()), leerProyecto: async (slug: string) => m.previos[Number(slug)] ?? null }));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-sonidos-inicio-"));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));
const log: string[] = [];
const nuevo = () => {
  const p = proyectoDePrueba();
  p.textos.push({ id: "t1", texto: "Hola", inicio: 1, duracion: 2, estilo: "titulo", posicion: "arriba" });
  Object.values(p.escenas)[1]!.palabras[0]!.texto = "Lluvia,";
  return p;
};
const nacer = (previos: (Proyecto | null)[]) => {
  m.previos = previos;
  m.buscar.mockResolvedValue(previos.map((_, i) => ({ slug: String(i) })));
  return conSonidosDeInicio(tmp, nuevo(), 0, (t) => log.push(t));
};
const suena = (p: Proyecto) => p.pistas.find((x) => x.id === PISTA_AUTO)?.clips.length ?? 0;
beforeEach(() => { log.length = 0; });

it("nace con sonidos, sin poner lo que nombra la voz por su cuenta", async () => {
  const p = await nacer([]);
  expect(suena(p)).toBeGreaterThan(0);
  expect(Object.keys(p.assets).some((a) => a.includes("rain"))).toBe(false);
  expect(log[0]).toMatch(/puestos solos/);
});

it("si se quitaron en dos de los últimos tres, el siguiente nace callado; los videos que nunca los tuvieron no cuentan", async () => {
  const con = await nacer([]);
  const sin = quitarSonidosSolos(con);
  expect(suena(await nacer([sin, proyectoDePrueba(), null, con, sin]))).toBe(0);
  expect(suena(await nacer([sin, proyectoDePrueba(), proyectoDePrueba(), con]))).toBeGreaterThan(0);
});

it("si algo falla, el video sigue sin sonidos y lo dice", async () => {
  m.buscar.mockRejectedValueOnce(new Error("base ocupada"));
  expect(suena(await conSonidosDeInicio(tmp, nuevo(), 0, (t) => log.push(t)))).toBe(0);
  expect(log[0]).toMatch(/base ocupada/);
});
