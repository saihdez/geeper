import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-papelera-"));
process.env.GEEPER_DATA = dir;
process.env.GEEPER_DB = path.join(dir, "prueba.db");

let p: typeof import("@/servicios/papelera");
let db: typeof import("@/lib/db")["db"];
beforeAll(async () => {
  execFileSync(path.join(process.cwd(), "node_modules", ".bin", "prisma"), ["db", "push"], { env: process.env, stdio: "ignore" });
  p = await import("@/servicios/papelera");
  db = (await import("@/lib/db")).db;
}, 60_000);

async function carpetas(): Promise<[clave: string, carpeta: string][]> {
  const [{ dirAvatar }, { dirCorrida3d }, { dirJuego }, { dirInvitacion }, { dirFuentes }] = await Promise.all([
    import("@/lib/avatares"), import("@/servicios/escenas3d"), import("@/servicios/juegos"), import("@/lib/invitaciones/construir"), import("@/lib/fuentes"),
  ]);
  const juego = (await (await import("@/servicios/juegos")).crearJuego({ descripcion: "Una nave esquiva asteroides", motor: "rapido" })).id;
  return [
    ["avatares:ana-1", dirAvatar("ana-1")], ["3d:portada-1", dirCorrida3d("portada-1")], [`juegos:${juego}`, dirJuego(juego)],
    ["invitaciones:boda-ana", dirInvitacion("boda-ana")], ["clips:0123456789ab", path.join(dirFuentes(), "0123456789ab")],
  ];
}

describe("papelera de la Biblioteca", () => {
  it("cada tipo de carpeta se elimina sin borrarse y vuelve igual", async () => {
    for (const [clave, carpeta] of await carpetas()) {
      fs.mkdirSync(carpeta, { recursive: true });
      fs.writeFileSync(path.join(carpeta, "algo.txt"), clave);
      await p.eliminar(clave);
      expect(fs.existsSync(carpeta), clave).toBe(false);
      await expect(p.eliminar(clave)).rejects.toThrow(/ya no está/);
      await p.restaurar(clave);
      expect(fs.readFileSync(path.join(carpeta, "algo.txt"), "utf8")).toBe(clave);
      await expect(p.restaurar(clave)).rejects.toThrow();
    }
  });

  it("un tablero vuelve con lo suyo", async () => {
    const t = await import("@/servicios/tableros");
    const { id } = await t.crearTablero("Ideas");
    await p.eliminar(`tableros:${id}`);
    expect(await t.leerTablero(id)).toBeNull();
    await p.restaurar(`tableros:${id}`);
    expect((await t.leerTablero(id))?.nombre).toBe("Ideas");
  });

  it("no toca lo que usa un trabajo, ni rutas o tipos inventados", async () => {
    const { dirAvatar } = await import("@/lib/avatares");
    fs.mkdirSync(dirAvatar("ocupada-9"), { recursive: true });
    await db.trabajo.create({ data: { tipo: "avatar.crear", motor: "wan2gp", estado: "pausado", payload: { avatar: "ocupada-9" } } });
    await expect(p.eliminar("avatares:ocupada-9")).rejects.toThrow(/trabajo en marcha/);
    expect(fs.existsSync(dirAvatar("ocupada-9"))).toBe(true);
    for (const clave of ["avatares:../papelera", "clips:../avatares", "webs:..", "otra:x", "constructor:x", "sin-tipo"]) await expect(p.eliminar(clave), clave).rejects.toThrow();
  });
});
