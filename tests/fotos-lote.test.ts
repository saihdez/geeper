import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PYTHON_CARAS } from "@/lib/caras";
import { PedidoLote } from "@/lib/fotos-lote";
import { FFMPEG } from "@/lib/rutas";
import type { Plan } from "@/servicios/artcraft-motor/catalogo";
import { generarParaArtcraft } from "@/servicios/artcraft-motor/generar";
import { guardarMedio, leerMedio, rutaArchivo } from "@/servicios/artcraft-motor/medios";
import { TIPO_VOZ, tipoDelPlan } from "@/servicios/artcraft-motor/trabajos";
import { arreglarFotos } from "@/servicios/fotos-lote";

const correr = promisify(execFile);
const ff = (...a: string[]) => correr(FFMPEG, ["-v", "error", "-y", ...a]);
const pixel = async (ruta: string, x: number, y: number) => [...(await correr(FFMPEG, ["-v", "error", "-i", ruta, "-vf", `format=rgba,crop=1:1:${x}:${y}:exact=1`, "-f", "rawvideo", "-"], { encoding: "buffer" })).stdout];

let dir = "";
const antes = process.env.GEEPER_DATA;
beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), "geeper-lote-"));
  process.env.GEEPER_DATA = dir;
});
afterAll(async () => {
  if (antes === undefined) delete process.env.GEEPER_DATA;
  else process.env.GEEPER_DATA = antes;
  await rm(dir, { recursive: true, force: true });
});

it("hay que elegir al menos un arreglo", () => {
  const foto = "m_" + "a".repeat(32);
  expect(PedidoLote.safeParse({ fotos: [foto] }).success).toBe(false);
  expect(PedidoLote.safeParse({ fotos: [foto], color: true }).success).toBe(true);
  expect(PedidoLote.safeParse({ fotos: ["../x"], color: true }).success).toBe(false);
});

describe.skipIf(!existsSync(PYTHON_CARAS))("varias fotos", () => {
  // Foto de 1200×800 con un cuadro rojo que ocupa de x0 a x1; el «modelo» de recorte falso marca justo ese cuadro.
  const foto = async (x0: number, x1: number) => {
    const ruta = path.join(dir, `f-${x0}.png`);
    await ff("-f", "lavfi", "-i", `color=c=0x3060a0:s=1200x800,drawbox=x=${x0}:y=300:w=${x1 - x0}:h=200:c=0xd02020:t=fill`, "-frames:v", "1", ruta);
    return (await guardarMedio({ ruta }, { origen: "subido", nombre: "mi foto.png" })).token;
  };
  const quitar = (x0: number, x1: number) => async (f: string, salida: string) => {
    await ff("-i", f, "-vf", `format=rgba,geq=r='r(X,Y)':g='g(X,Y)':b='b(X,Y)':a='255*between(X,${x0},${x1 - 1})*between(Y,300,499)'`, salida);
    return { ancho: 1200, alto: 800, cubre: 0.2 };
  };
  const ctx = { log: () => {}, etapa: async () => {} } as never;

  it("al cambiar de forma, el corte sigue a lo importante aunque esté a un lado", async () => {
    const t = await foto(950, 1150);
    const r = await arreglarFotos(ctx, "a", { lote: { fotos: [t], formas: ["1:1", "9:16"], fondo: "dejar", color: false } }, quitar(950, 1150));
    const [c, v] = await Promise.all(r.medios.map(leerMedio));
    expect([c!.ancho, c!.alto, v!.ancho, v!.alto]).toEqual([800, 800, 450, 800]);
    expect(c!.nombre).toBe("mi foto 1x1");
    // La vertical va de 750 a 1200: el cuadro queda entero, de 200 a 400.
    for (const x of [210, 300, 390]) expect((await pixel(rutaArchivo(v!), x, 400))[0], String(x)).toBeGreaterThan(150);
  });

  it("si lo importante no cabe, va la foto completa en vez de cortada", async () => {
    const t = await foto(100, 1100);
    const r = await arreglarFotos(ctx, "b", { lote: { fotos: [t], formas: ["9:16"], fondo: "dejar", color: false } }, quitar(100, 1100));
    const m = (await leerMedio(r.medios[0]!))!;
    expect(m.ancho! / m.alto!).toBeCloseTo(9 / 16, 2);
    expect((await pixel(rutaArchivo(m), Math.round(m.ancho! * 0.1), Math.round(m.alto! / 2)))[0]).toBeGreaterThan(150);
    expect((await pixel(rutaArchivo(m), Math.round(m.ancho! * 0.9), Math.round(m.alto! / 2)))[0]).toBeGreaterThan(150);
  });

  it("deja transparente o blanco, y una foto que falla no para a las demás", async () => {
    const t = await foto(400, 700);
    const mala = "m_" + "0".repeat(32);
    const r = await arreglarFotos(ctx, "c", { lote: { fotos: [mala, t], formas: [], fondo: "quitar", color: true } }, quitar(400, 700));
    expect(r).toMatchObject({ fallaron: 1, medios: [expect.any(String)] });
    expect((await pixel(rutaArchivo((await leerMedio(r.medios[0]!))!), 10, 10))[3]).toBe(0);
    const b = await arreglarFotos(ctx, "d", { lote: { fotos: [t], formas: ["1:1"], fondo: "blanco", color: false } }, quitar(400, 700));
    expect(Math.min(...await pixel(rutaArchivo((await leerMedio(b.medios[0]!))!), 5, 5))).toBeGreaterThan(250);
    await expect(arreglarFotos(ctx, "e", { lote: { fotos: [mala], color: true } })).rejects.toThrow(/Ya no está/);
  });
});

it("mejorar un audio lo deja a volumen de publicación, sin tarjeta, y quita la copia subida", async () => {
  const ruta = path.join(dir, "bajo.wav");
  await ff("-f", "lavfi", "-i", "sine=f=440:d=6,volume=-30dB", "-ar", "48000", ruta);
  const m = await guardarMedio({ ruta }, { origen: "subido", interno: true });
  const plan: Plan = { clase: "audio", modelo: "x", prompt: "bajo", modo: "mejorar", grabacion: m.token, mejora: "volumen", nombre: "bajo (mejorado)" };
  expect(tipoDelPlan(plan)).toBe(TIPO_VOZ);
  const r = await generarParaArtcraft({ log: () => {} } as never, "t", { plan });
  const nuevo = (await leerMedio(r.medios[0]!))!;
  const { stderr } = await correr(FFMPEG, ["-i", rutaArchivo(nuevo), "-af", "ebur128", "-f", "null", "-"]);
  const lufs = Number(/I:\s+(-?[\d.]+) LUFS\s+Threshold/.exec(stderr.slice(stderr.lastIndexOf("Summary")))![1]);
  expect(lufs).toBeGreaterThan(-16);
  expect(lufs).toBeLessThan(-12);
  expect((await leerMedio(m.token))!.quitado).toBeTruthy();
});
