/** El generador de videos de la Mac: deja la carpeta que lee el importador y, al relanzar, no repite lo hecho. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ guion: vi.fn(), json: vi.fn(), dibujar: vi.fn(), voz: vi.fn(), liberar: vi.fn() }));
vi.mock("@/lib/imagen-local", () => ({ imagenLocalPosible: () => true, imagenLocalLista: () => true, prepararImagenLocal: vi.fn(), dibujarLocal: m.dibujar }));
vi.mock("@/lib/gpu", () => ({ tomarGpu: async () => ({ liberar: m.liberar }) }));
vi.mock("@/lib/media", () => ({ probar: async () => ({ duracion: 17 }) }));
vi.mock("@/lib/proceso", async (o) => ({ ...(await o<object>()), correr: async (_c: string, a: string[]) => { fs.writeFileSync(a.at(-1)!, "mp3"); } }));
vi.mock("@/lib/voz-latina", () => ({ sintetizarLatina: m.voz }));
vi.mock("@/servicios/guion", () => ({ escribirGuion: m.guion }));
vi.mock("@/servicios/llm-local", () => ({ pedirJson: m.json }));

const { cuantasImagenes, generarMateriales } = await import("@/servicios/generador-propio");
const id = "01234567-89ab-cdef-0123-456789abcdef";
let dir: string;
const ctx = (signal = new AbortController().signal) => ({ dir, log: () => undefined, etapa: async () => undefined, signal });
const pedido = (x: object = {}) => ({ id, tema: "Pan", formato: "9:16" as const, mpt: { voice_name: "kokoro:ef_dora", voice_rate: 0.85, video_clip_duration: 6 } as never, ...x });
const tarea = (f: string) => path.join(dir, "mpt", id, f);

beforeEach(() => {
  vi.resetAllMocks();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-propio-"));
  m.guion.mockResolvedValue({ guion: "El pan huele a casa.", modelo: "x" });
  m.json.mockResolvedValue({ datos: { imagenes: ["bread on a table", "hands kneading dough", "an oven at dawn", "de más, no cuenta"] } });
  m.dibujar.mockImplementation(async (o: { salida: string }) => fs.writeFileSync(o.salida, "png"));
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

it("una imagen por tramo, con mínimo y tope", () => {
  expect([5, 17, 60, 600].map((s) => cuantasImagenes(s, 6))).toEqual([3, 3, 10, 14]);
});

it("deja guion, voz e imágenes como los espera el importador", async () => {
  await generarMateriales(ctx(), pedido());
  const s = JSON.parse(fs.readFileSync(tarea("script.json"), "utf8"));
  expect(s).toMatchObject({ propio: true, script: "El pan huele a casa.", params: { voice_name: "kokoro:ef_dora", video_clip_duration: 6 } });
  expect(s.material_sources.map((f: { local_file: string }) => f.local_file)).toEqual(["imagen-01.png", "imagen-02.png", "imagen-03.png"]);
  expect(s.material_sources[0].licencia).toMatch(/^Apache-2\.0/);
  expect(m.voz.mock.calls[0]!.slice(0, 3)).toEqual(["El pan huele a casa.", "ef_dora", 0.85]);
  expect(fs.existsSync(tarea("audio.mp3"))).toBe(true);
  expect(m.liberar).toHaveBeenCalledOnce();
});

it("si se corta, suelta la tarjeta y al relanzar sólo dibuja lo que falta, igual que iba", async () => {
  m.dibujar.mockImplementationOnce(async (o: { salida: string }) => fs.writeFileSync(o.salida, "png")).mockRejectedValueOnce(new Error("Cancelado"));
  await expect(generarMateriales(ctx(), pedido())).rejects.toThrow("Cancelado");
  expect(m.liberar).toHaveBeenCalledOnce();
  expect(fs.existsSync(tarea("script.json"))).toBe(false);
  const semilla = m.dibujar.mock.calls[1]![0].semilla;
  m.dibujar.mockClear();
  await generarMateriales(ctx(), pedido());
  expect(m.dibujar.mock.calls.map((c) => path.basename(c[0].salida))).toEqual(["imagen-02.png", "imagen-03.png"]);
  expect(m.dibujar.mock.calls[0]![0].semilla).toBe(semilla);
  expect([m.guion, m.voz, m.json].map((f) => f.mock.calls.length)).toEqual([1, 1, 1]);
});

it("usa el guion de la persona tal cual, y los datos del negocio no salen de la computadora", async () => {
  await generarMateriales(ctx(), pedido({ guion: " Mi guion. " }));
  expect(m.guion).not.toHaveBeenCalled();
  expect(m.json.mock.calls[0]![3]).toMatchObject({ nube: "rapido" });
  fs.rmSync(path.join(dir, "mpt"), { recursive: true });
  await generarMateriales(ctx(), pedido({ negocio: { nombre: "Panadería" } }));
  expect(m.guion.mock.calls[0]![2]).not.toHaveProperty("nube");
  expect(m.json.mock.calls[1]![3]).not.toHaveProperty("nube");
});
