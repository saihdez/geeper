/** «Avatar en 3D»: los tres pasos, lo que se guarda y que al volver a intentar no se repita la tarjeta. */
import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeEach, expect, it, vi } from "vitest";

const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "geeper-avatar3d-prueba-"));
process.env.GEEPER_DATA = tmp;
vi.mock("@/lib/blender", async (original) => ({ ...(await original<object>()), versionBlender: async () => "5.2.5" }));

const { leerAvatar } = await import("@/lib/avatares");
const { FFMPEG } = await import("@/lib/rutas");
const { guardarMedio, leerMedio } = await import("@/servicios/artcraft-motor/medios");
const { crearAvatar3d } = await import("@/servicios/avatar3d");

const png = path.join(tmp, "cuerpo.png");
execFileSync(FFMPEG, ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=64x96", "-frames:v", "1", png]);
const texto = Buffer.from('{"asset":{"version":"2.0"}} ');
const glb = Buffer.concat([Buffer.from("glTF"), Buffer.alloc(16), texto]);
glb.writeUInt32LE(2, 4);
glb.writeUInt32LE(glb.length, 8);
glb.writeUInt32LE(texto.length, 12);
glb.write("JSON", 16, "latin1");

const payload = { avatar: "sofia-1a2b", pedido: "0123456789ab" };
const etapas: string[] = [];
const ctx = { dir: tmp, log: () => {} };
const empezar = async (e: string) => void etapas.push(e);
const foto = vi.fn(async () => png);
const a3d = vi.fn(async () => ({ medios: [(await guardarMedio({ bytes: glb }, { origen: "generado", nombre: "Sofía (3D)", motor: "Pixal3D" })).token] }));
const guion = vi.fn(async (_: string, [, salida]: string[], op?: { log?: (l: string) => void }) => {
  await fs.writeFile(salida!, glb);
  op?.log?.('DATOS {"movimientos":["quieto","saludar"],"brazos":true,"piernas":false}');
});
const piezas = { foto, a3d, guion };

beforeEach(async () => {
  vi.clearAllMocks();
  etapas.length = 0;
  const dir = path.join(tmp, "avatares", payload.avatar);
  await fs.rm(dir, { recursive: true, force: true });
  await fs.mkdir(dir, { recursive: true });
  const hoy = "2026-12-26T00:00:00.000Z";
  await fs.writeFile(path.join(dir, "avatar.json"), JSON.stringify({ id: payload.avatar, nombre: "Sofía", descripcion: "x", estilo: "realista", origen: "descripcion", versiones: [], creado: hoy, actualizado: hoy, licencia: "x" }));
});
afterAll(() => fs.rm(tmp, { recursive: true, force: true }));

it("dibuja el cuerpo, lo pasa a 3D, le pone movimiento y el avatar recuerda cuál es el suyo", async () => {
  const r = await crearAvatar3d(ctx, "t1", payload, empezar, piezas as never);
  expect(etapas).toEqual(["Dibujando su cuerpo entero", "Pasando su cuerpo a 3D", "Poniéndole esqueleto y movimiento"]);
  expect((await leerAvatar(payload.avatar)).modelo3d).toMatchObject({ token: r.medios[0], movimientos: ["quieto", "saludar"] });
  expect(await leerMedio(r.medios[0]!)).toMatchObject({ clase: "mesh", categoria: "character", motor: "Pixal3D" });
});

it("si falla el esqueleto dice por qué, y al reintentar no vuelve a usar la tarjeta", async () => {
  guion.mockImplementationOnce(async (_, __, op) => { op?.log?.("AVISO No pude ponerle esqueleto."); throw new Error("código 1"); });
  await expect(crearAvatar3d(ctx, "t1", payload, empezar, piezas as never)).rejects.toThrow("No pude ponerle esqueleto.");
  await crearAvatar3d(ctx, "t2", payload, empezar, piezas as never);
  expect([foto.mock.calls.length, a3d.mock.calls.length, guion.mock.calls.length]).toEqual([1, 1, 2]);
});

it("pedirlo otra vez empieza de cero", async () => {
  await crearAvatar3d(ctx, "t1", payload, empezar, piezas as never);
  await crearAvatar3d(ctx, "t2", { ...payload, pedido: "ba9876543210" }, empezar, piezas as never);
  expect(foto).toHaveBeenCalledTimes(2);
});
