import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-eliminar-"));
process.env.GEEPER_DATA = dir;
process.env.GEEPER_DB = path.join(dir, "prueba.db");

type Mod = typeof import("@/lib/eliminar-proyecto");
let m: Mod;
let db: typeof import("@/lib/db")["db"];
let dirProyecto: typeof import("@/lib/rutas")["dirProyecto"];

beforeAll(async () => {
  execFileSync(path.join(process.cwd(), "node_modules", ".bin", "prisma"), ["db", "push"], { env: process.env, stdio: "ignore" });
  m = await import("@/lib/eliminar-proyecto");
  db = (await import("@/lib/db")).db;
  dirProyecto = (await import("@/lib/rutas")).dirProyecto;
}, 60_000);

async function crear(id: string) {
  await db.proyecto.create({ data: { id, slug: id, nombre: `Proyecto ${id}`, tema: "t", formato: "9:16", plantilla: "x" } });
  fs.mkdirSync(path.join(dirProyecto(id), "assets"), { recursive: true });
  fs.writeFileSync(path.join(dirProyecto(id), "geeper.json"), "{}");
}

describe("eliminar un proyecto", () => {
  it("restaurar desde la papelera conserva carpeta, versiones y trabajos", async () => {
    await crear("borrame");
    await db.trabajo.create({ data: { proyectoId: "borrame", tipo: "render.entregar", motor: "render", estado: "hecho", payload: {} } });
    const r = await m.eliminarProyecto("borrame");
    expect(r.nombre).toBe("Proyecto borrame");
    expect(fs.existsSync(dirProyecto("borrame"))).toBe(false);
    expect(r.papelera!.startsWith(m.dirPapelera())).toBe(true);
    expect(fs.readFileSync(path.join(r.papelera!, "geeper.json"), "utf8")).toBe("{}");
    expect(await m.enPapelera()).toContainEqual({ id: "borrame", nombre: "Proyecto borrame" });
    await m.restaurarProyecto("borrame");
    expect(fs.readFileSync(path.join(dirProyecto("borrame"), "geeper.json"), "utf8")).toBe("{}");
    expect((await db.proyecto.findUniqueOrThrow({ where: { id: "borrame" } })).estado).toBe("borrador");
    expect(await db.trabajo.count({ where: { proyectoId: "borrame" } })).toBe(1);
  });

  it("si volvió a la lista con restos, se elimina igual y se restaura el video de verdad", async () => {
    await crear("vuelto");
    const primera = await m.eliminarProyecto("vuelto");
    await db.proyecto.update({ where: { id: "vuelto" }, data: { estado: "fallido" } });
    fs.mkdirSync(path.join(dirProyecto("vuelto"), "logs"), { recursive: true });
    fs.renameSync(primera.papelera!, `${primera.papelera}-antes`);
    await db.sistema.update({ where: { clave: "papelera.proyecto.vuelto" }, data: { valor: JSON.stringify({ nombre: `${path.basename(primera.papelera!)}-antes`, estado: "ensamblado" }) } });
    await m.eliminarProyecto("vuelto");
    expect(fs.existsSync(dirProyecto("vuelto"))).toBe(false);
    await m.restaurarProyecto("vuelto");
    expect(fs.existsSync(path.join(dirProyecto("vuelto"), "geeper.json"))).toBe(true);
    expect((await db.proyecto.findUniqueOrThrow({ where: { id: "vuelto" } })).estado).toBe("ensamblado");
  });

  it("un trabajo de un video en la papelera no se vuelve a intentar", async () => {
    await crear("tirado");
    const t = await db.trabajo.create({ data: { proyectoId: "tirado", tipo: "render.entregar", motor: "render", estado: "fallido", payload: {} } });
    await m.eliminarProyecto("tirado");
    await expect((await import("@/lib/cola")).relanzar(t.id)).rejects.toThrow(/papelera/);
  });

  it("no se puede con un trabajo en la fila o corriendo; el proyecto queda igual", async () => {
    await crear("ocupado");
    await db.trabajo.create({ data: { proyectoId: "ocupado", tipo: "render.entregar", motor: "render", estado: "corriendo", payload: {} } });
    await expect(m.eliminarProyecto("ocupado")).rejects.toThrow(/trabajo en curso/);
    expect(fs.existsSync(dirProyecto("ocupado"))).toBe(true);
    expect(await db.proyecto.findUnique({ where: { id: "ocupado" } })).not.toBeNull();
  });

  it("un trabajo pausado protege la carpeta hasta que se cancele", async () => {
    await crear("pausa");
    await db.trabajo.create({ data: { proyectoId: "pausa", tipo: "render.entregar", motor: "render", estado: "pausado", payload: {} } });
    await expect(m.eliminarProyecto("pausa")).rejects.toThrow(/trabajo/);
    expect(fs.existsSync(dirProyecto("pausa"))).toBe(true);
  });

  it("sin carpeta igual se elimina de la lista; uno que no existe da un mensaje claro", async () => {
    await db.proyecto.create({ data: { id: "sincarpeta", slug: "sincarpeta", nombre: "x", tema: "t", formato: "9:16", plantilla: "x" } });
    expect((await m.eliminarProyecto("sincarpeta")).papelera).toBeNull();
    await expect(m.eliminarProyecto("no-existe")).rejects.toThrow(/ya no existe/);
  });

  it("el nombre en la papelera sirve en Windows (sin «:»)", () => {
    expect(m.nombreEnPapelera("mi-video", new Date("2026-11-22T03:04:05Z"))).toBe("mi-video-2026-11-22-03-04-05");
  });
});
