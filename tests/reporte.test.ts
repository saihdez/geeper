import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { VideoDeLaBase } from "@/lib/estadisticas/vista";
import { createTranslator } from "next-intl";
import es from "../mensajes/es.json";
import { frasesReporte } from "@/components/reporte-semana";
import { compararFotos, type Foto } from "@/lib/reporte";
import { guardarFotoSiToca, leerReporte, lunesDe } from "@/lib/reporte-disco";

const video = (id: string, vistas: number | null, publicada = "2026-11-01T10:00:00.000Z") => ({ id, titulo: id, publicada, vistas });
const foto = (tomada: string, ...videos: Foto["videos"]): Foto => ({ tomada, videos });

describe("tu semana en números", () => {
  it("cuenta lo publicado, las vistas ganadas y el que más creció", () => {
    const r = compararFotos(
      foto("2026-12-07T09:00:00.000Z", video("a", 100), video("b", 50), video("borrado", 900)),
      foto("2026-12-14T09:00:00.000Z", video("a", 130), video("b", 250), video("nuevo", 40, "2026-12-09T10:00:00.000Z")),
    );
    expect(r).toMatchObject({ publicados: 1, comparados: 2, ganadas: 230, creciente: { titulo: "b", ganadas: 200 }, repetir: "b" });
  });

  it("una cifra que falta es «sin dato», no cero", () => {
    const r = compararFotos(foto("2026-12-07T09:00:00.000Z", video("a", null), video("b", 10)), foto("2026-12-14T09:00:00.000Z", video("a", 500), video("b", null)));
    expect(r).toMatchObject({ comparados: 0, ganadas: null, creciente: null, repetir: null });
    expect(frasesReporte(r, createTranslator({ locale: "es", messages: es, namespace: "reporte" })).join(" ")).toContain("sin dato");
  });

  it("con pocas vistas no recomienda repetir", () => {
    const r = compararFotos(foto("2026-12-07T09:00:00.000Z", video("a", 1)), foto("2026-12-14T09:00:00.000Z", video("a", 9)));
    expect(r.creciente?.ganadas).toBe(8);
    expect(r.repetir).toBeNull();
  });
});

describe("foto semanal", () => {
  let dir = "";
  const antes = process.env.GEEPER_DATA;
  beforeEach(async () => {
    dir = await fs.mkdtemp(path.join(os.tmpdir(), "reporte-"));
    process.env.GEEPER_DATA = dir;
  });
  afterEach(async () => {
    if (antes === undefined) delete process.env.GEEPER_DATA;
    else process.env.GEEPER_DATA = antes;
    await fs.rm(dir, { recursive: true, force: true });
  });
  const leer = (vistas: number) => async () => [{ id: "a", titulo: "Pan", publicada: null, estadisticas: { vistas } }] as unknown as VideoDeLaBase[];

  it("la semana empieza el lunes", () => {
    expect(lunesDe(new Date(2026, 11, 14))).toBe("2026-12-14");
    expect(lunesDe(new Date(2026, 11, 20, 23))).toBe("2026-12-14");
  });

  it("se toma una vez por semana y compara aunque haya un hueco de varias", async () => {
    expect(await leerReporte()).toBeNull();
    expect(await guardarFotoSiToca(new Date(2026, 10, 3, 9), leer(10))).toBe(true);
    expect(await guardarFotoSiToca(new Date(2026, 10, 5, 9), leer(99))).toBe(false);
    expect(await leerReporte()).toBeNull();
    expect(await guardarFotoSiToca(new Date(2026, 11, 16, 9), leer(40))).toBe(true);
    const r = await leerReporte();
    expect(r?.ganadas).toBe(30);
    expect(r?.desde).toBe(new Date(2026, 10, 3, 9).toISOString());
  });

  it("sin videos publicados no guarda nada", async () => {
    expect(await guardarFotoSiToca(new Date(), async () => [])).toBe(false);
    expect(await fs.readdir(dir)).toEqual([]);
  });
});
