import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Proyecto } from "@/lib/esquema";
import { proyectoDePrueba } from "./fixtures";

const e = vi.hoisted(() => ({ reglas: [] as object[], activo: null as object | null, p: null as unknown, guardado: null as unknown, cola: [] as unknown[], carpeta: null as string | null, dir: "" }));
vi.mock("@/lib/db", () => ({ db: {
  proyecto: { findUniqueOrThrow: async () => ({ slug: "p", renders: [{ informeQc: { reglas: e.reglas } }] }) },
  trabajo: { findFirst: async () => e.activo },
} }));
vi.mock("@/lib/render", () => ({ versionDeProyecto: async () => ({ numero: 4, p: e.p }) }));
vi.mock("@/lib/cola", () => ({ encolar: async (...a: unknown[]) => void e.cola.push(a) }));
vi.mock("@/lib/plantillas", () => ({ obtenerPlantilla: async () => ({ datos: { musica: { carpeta: e.carpeta } } }) }));
vi.mock("@/lib/rutas", async (o) => ({ ...(await o<typeof import("@/lib/rutas")>()), dirProyecto: () => e.dir }));
vi.mock("@/lib/almacen", async (o) => ({ ...(await o<typeof import("@/lib/almacen")>()), registrarAssetsEnDb: async () => undefined, guardarEncima: async (_id: string, _n: string, fn: (p: unknown, v: number) => unknown) => { e.guardado = fn(e.p, 4); return 5; } }));
vi.mock("@/servicios/acortar-subtitulos", () => ({ acortarSubtitulos: async () => { throw new Error("IA apagada"); } }));
const { POST } = await import("@/app/api/proyectos/[id]/arreglar/route");

const pedir = async () => {
  const r = await POST(new Request("http://x", { method: "POST" }), { params: Promise.resolve({ id: "a" }) });
  return { estado: r.status, cuerpo: (await r.json()) as { hecho?: string[]; quedan?: string[] } };
};

describe("POST /arreglar", () => {
  beforeEach(() => { Object.assign(e, { reglas: [], activo: null, p: proyectoDePrueba(), guardado: null, cola: [], carpeta: null }); });

  it("corrige en una versión, crea el video una vez y dice lo que queda", async () => {
    const p = e.p as Proyecto;
    p.escenas.e01!.palabras.forEach((w, i) => { w.confianza = i === 2 ? 0.2 : 1; });
    e.reglas = [{ id: "duplicados", ok: false, medido: { congelados: [{ inicio: 1, dur: 1.5 }] } }, { id: "alineacion", ok: false }, { id: "licencias", ok: false }, { id: "pico", ok: true }];
    expect((await pedir()).cuerpo).toEqual({ hecho: ["imagen", "palabras"], quedan: ["licencias"] });
    expect((e.guardado as Proyecto).escenas.e01!.palabras[2]!.confianza).toBe(1);
    expect(e.cola).toEqual([["a", "render.entregar", { version: 5 }]]);
  });

  it("sin nada que cambiar vuelve a medir la misma versión, y lo que decide la persona no gasta un video", async () => {
    e.reglas = [{ id: "duplicados", ok: false, medido: { proporcion: 0.14, congelados: [] } }];
    expect((await pedir()).cuerpo.hecho).toEqual(["revision"]);
    expect(e.guardado).toBeNull();
    expect(e.cola).toEqual([["a", "render.entregar", { version: 4 }]]);
    e.cola = [];
    e.reglas = [{ id: "licencias", ok: false }, { id: "subtitulos", ok: false }];
    expect((await pedir()).cuerpo).toEqual({ hecho: [], quedan: ["licencias", "subtitulos"] });
    expect(e.cola).toEqual([]);
  });

  it("un final mudo sin música recibe una canción libre; si el estilo va sin música, lo decide la persona", async () => {
    e.dir = await fs.mkdtemp(path.join(os.tmpdir(), "arreglar-"));
    const p = e.p as Proyecto;
    p.pistas = p.pistas.filter((x) => x.id !== "musica");
    delete p.assets.musica;
    e.reglas = [{ id: "silencio", ok: false }];
    e.carpeta = "ninguna";
    expect((await pedir()).cuerpo).toEqual({ hecho: [], quedan: ["silencio"] });
    e.carpeta = null;
    expect((await pedir()).cuerpo).toEqual({ hecho: ["musica-nueva"], quedan: [] });
    const g = e.guardado as Proyecto;
    expect(g.pistas.filter((x) => x.id === "musica")).toHaveLength(1);
    await fs.access(path.join(e.dir, g.assets.musica!.ruta));
    await fs.rm(e.dir, { recursive: true });
  });

  it("no pisa un trabajo en marcha", async () => {
    e.activo = {};
    expect((await pedir()).estado).toBe(409);
  });
});
