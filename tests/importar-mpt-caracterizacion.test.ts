/** Fija lo que el importador de MPT guarda: clips en orden, voz, escenas, música al ritmo y los avisos claros. */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { importarMpt, type DatosImport } from "@/lib/importador";

const m = vi.hoisted(() => ({ guardar: vi.fn(), registrar: vi.fn(), pulsos: vi.fn(), latina: vi.fn(), sonidos: vi.fn(), pedido: {} as Record<string, unknown> }));
vi.mock("@/lib/almacen", async (original) => ({ ...(await original<object>()),
  crearCarpetas: vi.fn(), guardarProyecto: m.guardar, registrarAssetsEnDb: m.registrar,
  describirAsset: async (_: string, ruta: string, x: object) => ({ ...x, ruta, hash: "a".repeat(64), duracion: 12 }),
}));
vi.mock("@/lib/caras", async (original) => ({ ...(await original<object>()), conFocos: async (_: unknown, p: unknown) => ({ p }), marcarAuto: vi.fn() }));
vi.mock("@/lib/pulsos", async (original) => ({ ...(await original<object>()), proponerMusica: m.pulsos }));
vi.mock("@/lib/ediciones", async (original) => ({ ...(await original<object>()), aplicarEdicion: (p: object, e: object) => ({ ...p, alineado: e }) }));
vi.mock("@/lib/modelos", async (original) => ({ ...(await original<object>()), huellaPesos: async () => "pesos" }));
vi.mock("@/lib/pedido-video", async (original) => ({ ...(await original<object>()), leerPedido: async () => m.pedido }));
vi.mock("@/lib/regenerar", async (original) => ({ ...(await original<object>()), conAcentoLatino: () => true, sintetizarAsset: m.latina }));
vi.mock("@/lib/sonidos-auto", () => ({ conSonidosDeInicio: m.sonidos }));
vi.mock("@/lib/voz", async (original) => ({ ...(await original<object>()), alinearVozNueva: async () => palabras }));

const palabras = ["Uno", "dos", "tres", "cuatro", "cinco", "seis"].map((texto, i) => ({ texto, inicio: i * 2, fin: i * 2 + 1.5 }));
const taskId = "01234567-89ab-cdef-0123-456789abcdef";
let dir: string;
let log: string[];
const datos = (musica: object = { carpeta: "libre:alegre", licencia: "Apache-2.0", volumen: 0.2 }) => ({
  proyectoId: "p1", slug: "p1", nombre: "Prueba", tema: "Café", formato: "9:16", taskId, modeloImagen: "z-image", anuncio: ["tiktok", "tiktok"],
  plantilla: { slug: "base", datos: { voz: { motor: "kokoro", voz: "ef_dora", velocidad: 1, idioma: "es" }, mpt: { voice_name: "ef_dora", video_clip_duration: 6 }, musica, mostrar: undefined, tarjetaFinal: { titulo: "", duracion: 2.8 } } },
}) as unknown as DatosImport;
const tarea = async (cambios: object = {}, audio = true) => {
  const crudo = path.join(dir, "mpt", taskId);
  await fs.mkdir(crudo, { recursive: true });
  await fs.mkdir(path.join(dir, "assets"), { recursive: true });
  for (const n of ["b.mp4", "a.mp4"]) await fs.writeFile(path.join(crudo, n), n);
  if (audio) await fs.writeFile(path.join(crudo, "audio.mp3"), "voz");
  await fs.writeFile(path.join(crudo, "script.json"), JSON.stringify({ script: "Uno dos tres cuatro cinco seis", search_terms: ["x", "y"], params: { image_motion: "zoom", voice_rate: 1.2 }, material_sources: [{ local_file: "b.mp4", provider: "zimage", search_term: "x" }, { local_file: "a.mp4" }], ...cambios }));
};
const importar = (d = datos()) => importarMpt({ dir, log: (l: string) => log.push(l) } as unknown as Parameters<typeof importarMpt>[0], d);
const guardado = () => m.guardar.mock.calls[0]![1];

beforeEach(async () => {
  vi.resetAllMocks();
  m.guardar.mockResolvedValue(3);
  m.pulsos.mockResolvedValue(null);
  m.sonidos.mockImplementation(async (_dir: string, p: object) => p);
  m.latina.mockRejectedValue(new Error("sin voz"));
  m.pedido = {};
  log = [];
  dir = await fs.mkdtemp(path.join(os.tmpdir(), "geeper-importar-"));
});
afterEach(() => fs.rm(dir, { recursive: true, force: true }));

it("guarda clips en orden, voz de MPT, escenas y música", async () => {
  await tarea();
  expect(await importar()).toEqual({ version: 3, escenas: 2 });
  expect(guardado()).toMatchSnapshot();
  expect(await fs.readFile(path.join(dir, "assets/clip-01.mp4"), "utf8")).toBe("b.mp4");
  expect(m.registrar).toHaveBeenCalledWith("p1", guardado());
  expect(m.sonidos.mock.calls[0]![2]).toBe(2.8);
  expect(log.at(-1)).toBe("Importado: 2 escenas, 6 palabras, voz 12.0 s, versión 3");
});

it("con la voz latina usa la suya y sus palabras, sin repetir la de MPT", async () => {
  await tarea();
  m.latina.mockResolvedValue({ asset: { id: "voz-latina", tipo: "audio", source: "tts", licencia: "Apache-2.0", ruta: "assets/v.wav", hash: "b".repeat(64), duracion: 5 }, palabras: palabras.slice(0, 3) });
  await importar(datos({ carpeta: "ninguna" }));
  expect(Object.keys(guardado().assets)).toEqual(["clip-01", "clip-02", "voz-latina"]);
  expect(guardado().voz).toMatchObject({ acento: "latino", velocidad: 1 });
  expect(m.pulsos).not.toHaveBeenCalled();
  expect(m.sonidos).not.toHaveBeenCalled(); // Un estilo sin música va callado a propósito.
});

it("con una voz elegida en «Nuevo» no intenta la latina y la deja puesta", async () => {
  await tarea();
  m.pedido = { voz: { voz: "em_alex" }, cta: undefined };
  await importar();
  expect(m.latina).not.toHaveBeenCalled();
  expect(guardado().voz).toMatchObject({ voz: "em_alex", acento: "latino" });
});

it("alinea la música si tiene pulso y sigue sin alinear si falla", async () => {
  await tarea();
  m.pulsos.mockResolvedValueOnce({ bpm: 120, edicion: { inicio: 1.5 }, despues: { enPulso: 1, cortes: 1 } });
  await importar();
  expect(guardado().alineado).toEqual({ inicio: 1.5 });
  expect(log).toContain("Música: 120 BPM, empieza en 1.50 s; cortes en pulso 1/1");
  m.guardar.mockClear();
  m.pulsos.mockRejectedValueOnce(new Error("roto"));
  await importar();
  expect(guardado().alineado).toBeUndefined();
  expect(log).toContain("Aviso: no pude detectar los pulsos de la música (roto); sigo sin alinear");
});

it("falla claro con una tarea a medias", async () => {
  await tarea({ material_sources: [] });
  await expect(importar()).rejects.toThrow("no tiene material_sources o audio.mp3");
  await tarea({ search_terms: ["a", "b", "c", "d", "e"] });
  await expect(importar()).rejects.toThrow("MPT entregó 2 de 5 imágenes");
  expect(m.guardar).not.toHaveBeenCalled();
});

it("lo que hizo el generador de Geeper entra como imágenes, con su licencia y la voz de Geeper", async () => {
  await tarea({ propio: true, search_terms: ["bread"], material_sources: [{ local_file: "a.png", provider: "geeper", search_term: "bread", licencia: "Apache-2.0 (Z)", semilla: 7 }] });
  await fs.writeFile(path.join(dir, "mpt", taskId, "a.png"), "png");
  const d = datos({ carpeta: "ninguna" });
  Object.assign(d.plantilla.datos.voz, { motor: "mpt", voz: "kokoro:ef_dora" });
  await importar(d);
  expect(guardado().assets["clip-01"]).toMatchObject({ tipo: "imagen", ruta: "assets/clip-01.png", licencia: "Apache-2.0 (Z)", regenerar: { semilla: 7, prompt: "bread" } });
  expect(guardado().voz).toMatchObject({ motor: "kokoro", voz: "ef_dora" });
  expect(guardado().alineado).toMatchObject({ tipo: "efectosVisual" }); // Una imagen quieta se mueve despacio.
});
