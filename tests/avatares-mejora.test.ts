import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "geeper-mejora-"));
process.env.GEEPER_DATA = path.join(tmp, "datos");
// Sin Wan2GP: mejorar no lo necesita (no arranca sin la tarjeta).
process.env.GEEPER_WAN2GP = path.join(tmp, "no-esta");
const cola = vi.hoisted(() => ({ encolar: vi.fn(async () => ({ id: "t1" })) }));
vi.mock("@/lib/cola", async (original) => ({ ...(await original<object>()), encolar: cola.encolar }));
vi.mock("@/lib/db", () => ({ db: { trabajo: { findMany: async () => [] } } }));
vi.mock("@/lib/instalar-wan2gp", () => ({ revisarWan2gp: () => ({ falta: null }) }));

const { elegirRetoque, mejoraDePayload, mejorarAvatar, rutaRetrato, vistaAvatar } = await import("@/lib/avatares");
const { FFMPEG } = await import("@/lib/rutas");
const { POST } = await import("@/app/api/avatares/[id]/route");

const ID = "modelo-1a2b";
const dir = path.join(tmp, "datos", "avatares", ID);
const ctx = { dir: tmp, log: () => {} };
/** Ancho y alto, del encabezado del PNG. */
const medida = async (ruta: string) => { const b = await fs.readFile(ruta); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
const pedir = (cuerpo: unknown) => POST(new Request("http://localhost/api/avatares/x", { method: "POST", body: JSON.stringify(cuerpo) }), { params: Promise.resolve({ id: ID }) });

async function armar() {
  await fs.rm(dir, { recursive: true, force: true });
  await fs.mkdir(dir, { recursive: true });
  execFileSync(FFMPEG, ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc=size=64x96", "-frames:v", "1", path.join(dir, "retrato.png")]);
  const ahora = "2026-12-22T04:00:00.000Z";
  await fs.writeFile(path.join(dir, "avatar.json"), JSON.stringify({
    id: ID, nombre: "Modelo", descripcion: "personaje de prueba", estilo: "hiperreal", origen: "descripcion", versiones: [],
    creado: ahora, actualizado: ahora, licencia: "Apache-2.0 (Tongyi-MAI/Z-Image-Turbo); generado con WanGP",
  }));
}

describe("mejorar el retrato (ampliar sin cambiar la cara)", () => {
  beforeAll(armar);
  afterAll(() => fs.rm(tmp, { recursive: true, force: true }));

  it("el pedido de la interfaz se lee tal cual y lo que no es, se rechaza", () => {
    expect(mejoraDePayload({ mejorar: { factor: 2 } })).toEqual({ factor: 2 });
    expect(mejoraDePayload({})).toEqual({});
    expect(() => mejoraDePayload({ mejorar: { metodo: "otro" } })).toThrow();
    expect(() => mejoraDePayload({ mejorar: { factor: 9 } })).toThrow();
  });

  it("«Ampliar ×2» deja una opción esperando y el retrato no cambia hasta elegirla", async () => {
    await armar();
    const a = await mejorarAvatar(ctx, ID, { factor: 2 });
    expect(a.retoque?.nota).toBe("Ampliar ×2");
    expect(a.retoque?.tomas).toEqual(["toma-1.png"]);
    const dirRetoque = path.join(dir, "_retoques", a.retoque!.corrida);
    expect(await medida(path.join(dirRetoque, "toma-1.png"))).toEqual([128, 192]);
    // Nada cambia en la biblioteca hasta que la persona elija mirando.
    expect(await medida(rutaRetrato(ID))).toEqual([64, 96]);
    const v = vistaAvatar(a);
    expect(v.retoque?.opciones).toHaveLength(1);
    expect(v.retoque?.opciones[0]).toMatch(/^\/api\/archivos\/avatares\/modelo-1a2b\/_retoques\//);

    const elegido = await elegirRetoque(ID, 1);
    expect(await medida(rutaRetrato(ID))).toEqual([128, 192]);
    // El retrato de antes queda guardado y se puede deshacer desde la página Avatares.
    expect(elegido.versiones.map((v) => v.nota)).toEqual(["Ampliar ×2"]);
    expect(await medida(path.join(dir, elegido.versiones[0]!.archivo))).toEqual([64, 96]);
  }, 60000);

  it("la API acepta mejorar o retocar, pero no los dos ni ninguno", async () => {
    await armar();
    expect((await pedir({ mejorar: { factor: 2 } })).status).toBe(201);
    expect(cola.encolar).toHaveBeenLastCalledWith(null, "avatar.mejorar", { avatar: ID, mejorar: { factor: 2 } });
    expect((await pedir({ instruccion: "ponle lentes" })).status).toBe(201);
    expect(cola.encolar).toHaveBeenLastCalledWith(null, "avatar.retocar", expect.objectContaining({ avatar: ID, instruccion: "ponle lentes" }));
    expect((await pedir({})).ok).toBe(false);
    expect((await pedir({ mejorar: { factor: 2 }, instruccion: "ponle lentes" })).ok).toBe(false);
    expect(cola.encolar).toHaveBeenCalledTimes(2);
  });

  it("los refinadores de cara son para videos: lo dice antes de gastar la pasada", async () => {
    await armar();
    await expect(mejorarAvatar(ctx, ID, { metodo: "h3facerefine" })).rejects.toThrow(/sólo funciona con videos/);
    // Y no dejó ninguna corrida a medias.
    expect((await fs.readdir(dir)).includes("_retoques")).toBe(false);
  });

  it("un avatar sin retrato se explica, en vez de fallar adentro de la pasada", async () => {
    await armar();
    await fs.rm(rutaRetrato(ID));
    await expect(mejorarAvatar(ctx, ID, { factor: 1.5 })).rejects.toThrow(/no tiene retrato que mejorar/);
  });
});
