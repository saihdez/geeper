import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PerfilNegocio } from "@/lib/perfil";
import { PLANTILLAS_INICIALES } from "@/lib/plantillas";
import { slugEstilo, valoresPara } from "@/lib/presets";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-estilos-"));
process.env.GEEPER_DATA = dir;
process.env.GEEPER_DB = path.join(dir, "prueba.db");

let db: typeof import("@/lib/db")["db"];
let ruta: typeof import("@/app/api/negocios/route");
let rutaPerfil: typeof import("@/app/api/perfil/route");
let obtenerPlantilla: typeof import("@/lib/plantillas")["obtenerPlantilla"];

beforeAll(async () => {
  execFileSync(path.join(process.cwd(), "node_modules", ".bin", "prisma"), ["db", "push"], { env: process.env, stdio: "ignore" });
  db = (await import("@/lib/db")).db;
  ruta = await import("@/app/api/negocios/route");
  rutaPerfil = await import("@/app/api/perfil/route");
  obtenerPlantilla = (await import("@/lib/plantillas")).obtenerPlantilla;
  const base = PLANTILLAS_INICIALES.find((p) => p.slug === "dimerso")!;
  await db.plantilla.create({ data: { slug: base.slug, nombre: base.nombre, datos: base.datos } });
}, 60_000);

beforeEach(async () => {
  fs.rmSync(path.join(dir, "negocios.json"), { force: true });
  fs.rmSync(path.join(dir, "perfil.json"), { force: true });
  await db.sistema.deleteMany();
  await db.plantilla.deleteMany({ where: { slug: { not: "dimerso" } } });
});

const pedir = (cuerpo: unknown) => new Request("http://x", { method: "POST", body: JSON.stringify(cuerpo) });
async function accion(cuerpo: unknown) {
  const r = await ruta.POST(pedir(cuerpo));
  return ((await r.json()) as { lista: { activo: string; negocios: { id: string }[] } }).lista;
}
const datos = (nombre: string, color: string) => ({ nombre, preset: "tienda", enlace: "https://a.example", colores: { principal: color } });
const marca = async (slug: string) => (await obtenerPlantilla(slug)).datos.marca.texto;

describe("cada negocio con su estilo", () => {
  it("el nombre del estilo: el dueño usa «mi-negocio», los demás llevan su id", () => {
    expect(slugEstilo("a", "a")).toBe("mi-negocio");
    expect(slugEstilo("a", null)).toBe("mi-negocio");
    expect(slugEstilo("b", "a")).toBe("mi-negocio-b");
    const p = PerfilNegocio.parse(datos("Luna", "#c2410c"));
    expect(valoresPara({ ...p, slugEstilo: "mi-negocio-b" }, "nuevo-video").estilo).toBe("mi-negocio-b");
  });

  it("cambiar de negocio no le pone la marca de otro a lo que ya se hizo", async () => {
    const a = (await accion({ accion: "guardar", datos: datos("Panadería Sol", "#c2410c") })).activo;
    const b = (await accion({ accion: "guardar", datos: datos("Salón Luna", "#0e7490") })).activo;
    expect(await marca("mi-negocio")).toBe("Panadería Sol");
    expect(await marca(`mi-negocio-${b}`)).toBe("Salón Luna");
    await accion({ accion: "activar", id: a });
    await accion({ accion: "activar", id: b });
    expect(await marca("mi-negocio")).toBe("Panadería Sol");
    // Editar el que no está en uso actualiza el suyo y nada más.
    await accion({ accion: "guardar", id: a, datos: datos("Panadería Aurora", "#c2410c") });
    expect(await marca("mi-negocio")).toBe("Panadería Aurora");
    expect(await marca(`mi-negocio-${b}`)).toBe("Salón Luna");
    // Borrarlo deja su estilo: los videos lo usan.
    await accion({ accion: "borrar", id: b });
    expect(await marca(`mi-negocio-${b}`)).toBe("Salón Luna");
  });

  it("quien ya tenía uno solo sigue igual, con sus ajustes de «Tu estilo»", async () => {
    fs.writeFileSync(path.join(dir, "perfil.json"), JSON.stringify(datos("Café Río", "#0e7490")));
    const base = (await obtenerPlantilla("mi-negocio")).datos;
    await db.plantilla.update({ where: { slug: "mi-negocio" }, data: { datos: { ...base, cta: "Ven hoy" } } });
    const nuevo = (await accion({ accion: "guardar", datos: datos("Otro", "#c2410c") })).activo;
    expect((await obtenerPlantilla("mi-negocio")).datos.cta).toBe("Ven hoy");
    expect(await marca("mi-negocio")).toBe("Café Río");
    const r = await rutaPerfil.GET();
    expect(((await r.json()) as { estilo: string }).estilo).toBe(`mi-negocio-${nuevo}`);
  });

  const logo = () => {
    fs.mkdirSync(path.join(dir, "marcas-web"), { recursive: true });
    fs.writeFileSync(path.join(dir, "marcas-web", "logo-a.svg"), "<svg/>");
    return "marcas-web/logo-a.svg";
  };
  const guardarEstilo = async (slug: string, d: unknown) =>
    (await import("@/app/api/plantillas/[slug]/route")).PUT(new Request("http://x", { method: "PUT", body: JSON.stringify({ datos: d }) }), { params: Promise.resolve({ slug }) });
  const leido = async (id: string) => (await import("@/lib/perfil-disco")).leerNegocios().negocios.find((n) => n.id === id)!;

  it("lo que se cambia en el estilo vuelve al negocio, también con el logo del negocio puesto", async () => {
    const id = (await accion({ accion: "guardar", datos: { ...datos("Farol", "#f5b301"), logo: logo() } })).activo;
    const d = (await obtenerPlantilla("mi-negocio")).datos;
    const r = await guardarEstilo("mi-negocio", { ...d, colores: { ...d.colores, acento1: "#0e7490" }, tipografia: { ...d.tipografia, titulos: "Archivo Black" } });
    expect(r.status).toBe(200);
    expect(await leido(id)).toMatchObject({ nombre: "Farol", logo: "marcas-web/logo-a.svg", colores: { principal: "#0e7490" } });
    expect((await import("@/lib/memoria-disco")).memoriaDe(id).imagen).toEqual({ titulos: "Archivo Black" });
    // Un logo subido desde el editor queda donde lo buscan las webs.
    fs.mkdirSync(path.join(dir, "plantillas", "x"), { recursive: true });
    const subido = path.join(dir, "plantillas", "x", "logo-b.png");
    fs.writeFileSync(subido, "b");
    const d2 = (await obtenerPlantilla("mi-negocio")).datos;
    await guardarEstilo("mi-negocio", { ...d2, marca: { ...d2.marca, logo: subido } });
    expect((await leido(id)).logo).toBe("marcas-web/logo-b.png");
    expect(fs.existsSync(path.join(dir, "marcas-web", "logo-b.png"))).toBe(true);
  });

  it("cambiar el color del negocio no borra la frase final ni la música ajustadas en su estilo", async () => {
    const id = (await accion({ accion: "guardar", datos: datos("Farol", "#f5b301") })).activo;
    const d = (await obtenerPlantilla("mi-negocio")).datos;
    await guardarEstilo("mi-negocio", { ...d, cta: "Pruébalo hoy", musica: { ...d.musica, volumen: 0.3 } });
    await accion({ accion: "guardar", id, datos: datos("Farol", "#c2410c") });
    const e = (await obtenerPlantilla("mi-negocio")).datos;
    expect(e).toMatchObject({ cta: "Pruébalo hoy", musica: { volumen: 0.3 }, colores: { acento1: "#c2410c" } });
  });
});
