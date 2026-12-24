/** Las voces rápidas en español de «Música y voz»: acento de Latinoamérica; los demás idiomas, como siempre. */
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, expect, it, vi } from "vitest";

const d = vi.hoisted(() => ({ correr: vi.fn(async (..._a: unknown[]) => ({ codigo: 0, stdout: "", stderr: "" })), sintetizar: vi.fn(async () => {}) }));
const cache = mkdtempSync(path.join(os.tmpdir(), "geeper-latina-"));
process.env.HYPERFRAMES_CACHE_DIR = cache;
vi.mock("@/lib/proceso", () => ({ correr: d.correr }));
vi.mock("@/lib/voz", () => ({ sintetizar: d.sintetizar }));
const { sintetizarLatina } = await import("@/lib/voz-latina");
const decir = (voz: string) => sintetizarLatina("Gracias.", voz, 1, path.join(cache, "v.wav"), () => {});
beforeEach(() => vi.clearAllMocks());

it("sin los modelos usa el camino de siempre, que los baja; con ellos, la pronunciación latina", async () => {
  await decir("ef_dora");
  expect(d.sintetizar).toHaveBeenCalledOnce();
  expect(d.correr).not.toHaveBeenCalled();
  for (const [carpeta, archivo] of [["models", "kokoro-v1.0.onnx"], ["voices", "voices-v1.0.bin"]] as const) {
    mkdirSync(path.join(cache, "tts", carpeta), { recursive: true });
    writeFileSync(path.join(cache, "tts", carpeta, archivo), "");
  }
  await decir("ef_dora");
  expect(d.sintetizar).toHaveBeenCalledOnce();
  expect(d.correr.mock.calls[0]![1]).toEqual(["-I", expect.stringMatching(/voz_latina\.py$/)]);
  expect(JSON.parse((d.correr.mock.calls[0]![2] as { entrada: string }).entrada)).toMatchObject({ voz: "ef_dora", texto: "Gracias." });
  await decir("af_heart");
  expect(d.sintetizar).toHaveBeenCalledTimes(2);
});
