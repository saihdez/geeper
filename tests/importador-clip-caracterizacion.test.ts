/** Fija el geeper.json que arma un clip con cada encuadre, sin ffmpeg, caras ni whisper. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import type { Proyecto } from "@/lib/esquema";
import { proyectoDePrueba } from "./fixtures";

const e = vi.hoisted(() => ({ cara: {} as Record<string, unknown>, guardado: null as unknown, nota: "" }));
vi.mock("@/lib/almacen", () => ({
  crearCarpetas: async () => undefined,
  registrarAssetsEnDb: async () => undefined,
  guardarProyecto: async (_id: string, p: unknown, nota: string) => { e.guardado = p; e.nota = nota; return 7; },
  describirAsset: async (_dir: string, ruta: string, d: object) => ({ ...d, ruta, hash: "a".repeat(64), duracion: 12, ancho: 1080, alto: 1920 }),
}));
vi.mock("@/lib/fuentes", async (o) => ({
  ...(await o<object>()),
  leerFuente: async () => ({ id: "f1", video: import.meta.filename, info: { duracion: 30, titulo: "Directo", canal: "Kai", url: "https://ejemplo.test/v", plataforma: "youtube" } }),
}));
vi.mock("@/lib/media", async (o) => ({ ...(await o<object>()), huellaFfmpeg: async () => "ff", probar: async () => ({ duracion: 30 }), tieneFiltro: async () => false, ffmpeg: async () => undefined }));
vi.mock("@/lib/modelos", async (o) => ({ ...(await o<object>()), etiquetaPesos: async () => "p", huellaPesos: async () => "h" }));
vi.mock("@/lib/pasos", async (o) => ({ ...(await o<object>()), paso: async (_c: unknown, _n: string, _d: unknown, salidas: string[], hacer: (t: string[]) => unknown) => hacer(salidas) }));
vi.mock("@/lib/reencuadre", async (o) => ({ ...(await o<object>()), detectar: async () => e.cara, hornear: async () => undefined }));
vi.mock("@/lib/voz-limpia", async (o) => ({ ...(await o<object>()), limpiarVoz: async () => undefined }));
vi.mock("@/lib/confianza", async (o) => ({ ...(await o<object>()), detectarSilencios: async () => [] }));
vi.mock("@/lib/voz", async (o) => ({
  ...(await o<object>()), motorTranscripcion: async () => "m",
  transcribir: async () => Array.from({ length: 24 }, (_, i) => ({ text: i % 8 === 7 ? `fin${i}.` : `palabra${i}`, start: i * 0.5, end: i * 0.5 + 0.4, probability: 0.9 })),
}));
const { importarClip } = await import("@/lib/importador-clip");

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-clip-"));
fs.mkdirSync(path.join(dir, "assets"));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
beforeEach(() => { e.cara = { ok: true, filtro: "crop", params: { x: 1 }, resumen: "cara a la izquierda" }; });

const base = proyectoDePrueba();
const importar = async (mas: object) => {
  const registro: string[] = [];
  const r = await importarClip({ dir, log: (t: string) => registro.push(t) } as never, {
    proyectoId: "p1", slug: "s", nombre: "Clip", tema: "Clip", formato: "9:16", fuenteId: "f1", inicio: 3, fin: 13, encuadre: "cubrir", idioma: "es",
    plantilla: { slug: "base", datos: { voz: base.voz, mostrar: [] } as never }, ...mas,
  });
  const p = e.guardado as Proyecto;
  return { r, registro, nota: e.nota, textos: p.textos, clips: p.pistas.map((x) => x.clips), escenas: p.escenas, marcadores: p.marcadores, origen: p.origen, marca: p.marca, assets: p.assets };
};

it.each<[string, object, object?]>([
  ["tal cual", {}],
  ["react con título y gancho", { encuadre: "react", titulo: "Título", gancho: "Mira esto" }],
  ["cara, sin una cara estable", { encuadre: "cara", titulo: "Título", gancho: "Mira esto" }, { ok: false, motivo: "no hay cara" }],
  ["react fuera de 9:16", { encuadre: "react", formato: "16:9" }],
  ["propio, con permiso y sin mejorar la voz", { propio: true, permiso: "sí", mejorarVoz: false }],
])("arma el clip: %s", async (_, mas, cara) => {
  if (cara) e.cara = cara as Record<string, unknown>;
  expect(await importar(mas)).toMatchSnapshot();
});

it("rechaza un tramo vacío o fuera de la fuente", async () => {
  await expect(importar({ inicio: 5, fin: 5 })).rejects.toThrow("El tramo está vacío");
  await expect(importar({ inicio: 40, fin: 50 })).rejects.toThrow("cae fuera de la fuente");
});
