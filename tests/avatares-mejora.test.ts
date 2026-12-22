import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

// El post-proceso se corre con un wgp.py falso (lo mismo que tests/wan2gp.test.ts): node en vez de Python.
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "geeper-mejora-"));
process.env.GEEPER_DATA = path.join(tmp, "datos");
// La pasada revisa el disco antes (2 GB + reserva); aquí la reserva se baja para no depender del equipo.
process.env.GEEPER_MARGEN_DISCO_GB = "0";
const wgp = path.join(tmp, "Wan2GP");
await fs.mkdir(wgp, { recursive: true });
await fs.copyFile(path.join(process.cwd(), "tests", "fixtures-wan2gp", "wgp-postproceso.py"), path.join(wgp, "wgp.py"));
process.env.GEEPER_WAN2GP = wgp;
process.env.GEEPER_WAN2GP_PYTHON = process.execPath;

const { elegirRetoque, mejoraDePayload, mejorarAvatar, rutaRetrato, vistaAvatar } = await import("@/lib/avatares");

const ID = "modelo-1a2b";
const dir = path.join(tmp, "datos", "avatares", ID);
const ctx = { dir: tmp, log: () => {} };

async function armar() {
  await fs.rm(dir, { recursive: true, force: true });
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, "retrato.png"), "retrato-original");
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
    // La pasada es de CPU y no toma la tarjeta: corre en la fila normal.
    const dirRetoque = path.join(dir, "_retoques", a.retoque!.corrida);
    expect(await fs.readFile(path.join(dirRetoque, "toma-1.png"), "utf8")).toContain("lanczos*2");
    // Nada cambia en la biblioteca hasta que la persona elija mirando.
    expect(await fs.readFile(rutaRetrato(ID), "utf8")).toBe("retrato-original");
    const v = vistaAvatar(a);
    expect(v.retoque?.opciones).toHaveLength(1);
    expect(v.retoque?.opciones[0]).toMatch(/^\/api\/archivos\/avatares\/modelo-1a2b\/_retoques\//);

    const elegido = await elegirRetoque(ID, 1);
    expect(await fs.readFile(rutaRetrato(ID), "utf8")).toContain("lanczos*2");
    // El retrato de antes queda guardado y se puede deshacer desde la página Avatares.
    expect(elegido.versiones.map((v) => v.nota)).toEqual(["Ampliar ×2"]);
    expect(await fs.readFile(path.join(dir, elegido.versiones[0]!.archivo), "utf8")).toBe("retrato-original");
  }, 60000);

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
