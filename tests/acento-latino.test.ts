/** El acento latino de los videos nuevos: lo dice el Kokoro de aquí, y un video de antes sigue igual al rehacer una escena. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, expect, it, vi } from "vitest";

const d = vi.hoisted(() => ({ dichas: [] as string[] }));
vi.mock("@/lib/voz", async (orig) => ({
  ...(await orig<typeof import("@/lib/voz")>()),
  sintetizar: async (_t: string, voz: string, vel: number, salida: string) => { d.dichas.push(`españa ${voz} ${vel}`); fs.writeFileSync(salida, "wav"); },
  alinearVozNueva: async () => [{ texto: "Gracias.", inicio: 0, fin: 0.4 }],
}));
vi.mock("@/lib/voz-latina", () => ({
  sintetizarLatina: async (_t: string, voz: string, vel: number, salida: string, _l: unknown, calma: number) => { d.dichas.push(`latina ${voz} ${vel * calma}`); fs.writeFileSync(salida, "wav"); },
}));
vi.mock("@/lib/almacen", () => ({ describirAsset: async (_d: string, ruta: string, a: object) => ({ ...a, ruta, duracion: 1 }) }));
vi.mock("@/lib/modelos", () => ({ huellaPesos: async () => null }));
const { conAcentoLatino, sintetizarAsset } = await import("@/lib/regenerar");
const { Voz } = await import("@/lib/esquema");
const ctx = { dir: "", log: () => {} };
beforeEach(() => { ctx.dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-acento-")); fs.mkdirSync(path.join(ctx.dir, "assets")); d.dichas.length = 0; });

it("sólo las voces rápidas en español de un video nuevo", () => {
  const v = (motor: string, voz: string, acento?: "latino") => conAcentoLatino(Voz.parse({ motor, voz, acento }));
  expect(v("mpt", "kokoro:ef_dora", "latino")).toBe(true);
  expect(v("kokoro", "em_alex", "latino")).toBe(true);
  expect(v("mpt", "kokoro:ef_dora")).toBe(false);
  expect(v("kokoro", "af_heart", "latino")).toBe(false);
  expect(v("voxcpm", "ernesto-1a2b", "latino")).toBe(false);
});

it("un video nuevo suena latino aunque su estilo diga MPT; uno de antes no cambia", async () => {
  const nueva = await sintetizarAsset(ctx, { voz: Voz.parse({ motor: "mpt", voz: "kokoro:ef_dora", velocidad: 0.85, acento: "latino" }) }, "Gracias.");
  const vieja = await sintetizarAsset(ctx, { voz: Voz.parse({ motor: "kokoro", voz: "ef_dora", velocidad: 0.85 }) }, "Gracias.");
  expect(d.dichas).toEqual(["latina ef_dora 0.85", "españa ef_dora 0.85"]);
  expect(nueva.asset.id).not.toBe(vieja.asset.id);
  expect(nueva.asset.regenerar).toMatchObject({ motor: "kokoro", voz: "ef_dora", acento: "latino" });
});
