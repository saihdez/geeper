import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PLANTILLAS_INICIALES } from "@/lib/plantillas";
import { resumirAspecto, type Aspecto } from "@/lib/webs/aspecto";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-identidades-"));
process.env.GEEPER_DATA = dir;
process.env.GEEPER_DB = path.join(dir, "prueba.db");

let db: typeof import("@/lib/db")["db"];
let ruta: typeof import("@/app/api/negocios/route");
let disco: typeof import("@/lib/perfil-disco");
let memoria: typeof import("@/lib/memoria-disco");
let webs: typeof import("@/servicios/webs/disco");
let obtenerPlantilla: typeof import("@/lib/plantillas")["obtenerPlantilla"];

beforeAll(async () => {
  execFileSync(path.join(process.cwd(), "node_modules", ".bin", "prisma"), ["db", "push"], { env: process.env, stdio: "ignore" });
  db = (await import("@/lib/db")).db;
  ruta = await import("@/app/api/negocios/route");
  disco = await import("@/lib/perfil-disco");
  memoria = await import("@/lib/memoria-disco");
  webs = await import("@/servicios/webs/disco");
  obtenerPlantilla = (await import("@/lib/plantillas")).obtenerPlantilla;
}, 90_000);

beforeEach(async () => {
  for (const f of ["negocios.json", "perfil.json", "empresas.json", "identidades.json", "memoria"]) fs.rmSync(path.join(dir, f), { recursive: true, force: true });
  await db.sistema.deleteMany();
  await db.plantilla.deleteMany();
  const base = PLANTILLAS_INICIALES.find((p) => p.slug === "dimerso")!;
  await db.plantilla.create({ data: { slug: base.slug, nombre: base.nombre, datos: base.datos } });
});

async function accion(cuerpo: unknown) {
  const r = await ruta.POST(new Request("http://x", { method: "POST", body: JSON.stringify(cuerpo) }));
  const d = (await r.json()) as { lista: { activo: string }; error?: string };
  if (!r.ok) throw new Error(d.error);
  return d.lista;
}
const crear = async (nombre: string, color: string, empresa?: string) =>
  (await accion({ accion: "guardar", datos: { nombre, preset: "tecnologia", enlace: `https://${nombre.toLowerCase()}.example`, colores: { principal: color }, empresa } })).activo;
const leido = (id: string) => disco.leerNegocios().negocios.find((n) => n.id === id)!;
const estilo = async (id: string) => (await obtenerPlantilla(await (await import("@/lib/estilo-negocio")).slugDeNegocio(id))).datos;

const ASPECTO: Aspecto = {
  fondo: "#060b19", superficie: "#0b1327", tinta: "#edf0f6", tenue: "#b3bccd", boton: "#f1f3f8", sobreBoton: "#07112a", realce: "#62a9f2",
  radio: "999px", titulos: "Inter", texto: "Inter", peso: 300, centrada: false, titulo: "Un negocio ya es un sistema.", bajada: "Software para negocios que quieren crecer.", llamado: "Hablemos",
};

describe("varias marcas con la misma identidad", () => {
  it("comparten colores y letra, conservan nombre y frase, y siguen los cambios", async () => {
    const mar = await crear("Mar", "#4da3ff");
    const ola = await crear("Ola", "#c2410c", mar);
    await accion({ accion: "identidad", id: ola, identidad: mar });
    expect(leido(ola)).toMatchObject({ nombre: "Ola", identidad: mar, colores: { principal: "#4da3ff" } });
    expect((await estilo(ola)).marca.texto).toBe("Ola");
    await accion({ accion: "guardar", id: mar, datos: { ...leido(mar), colores: { principal: "#0e7490" } } });
    expect(leido(ola).colores?.principal).toBe("#0e7490");
    expect((await estilo(ola)).colores.acento1).toBe((await estilo(mar)).colores.acento1);
    // Editar la marca no le quita la identidad; volver a la suya deja la copia.
    await accion({ accion: "guardar", id: ola, datos: { nombre: "Ola Azul", preset: "tecnologia", enlace: "https://ola.example", empresa: mar } });
    expect(leido(ola)).toMatchObject({ nombre: "Ola Azul", identidad: mar });
    await accion({ accion: "identidad", id: ola, identidad: null });
    await accion({ accion: "guardar", id: mar, datos: { ...leido(mar), colores: { principal: "#c2410c" } } });
    expect(leido(ola).identidad).toBeUndefined();
    expect(leido(ola).colores?.principal).toBe("#0e7490");
  });

  it("también una identidad aparte, y nunca en cadena", async () => {
    const mar = await crear("Mar", "#4da3ff");
    const ola = await crear("Ola", "#c2410c");
    const sal = await crear("Sal", "#0e7490");
    await accion({ accion: "identidad", id: sal, identidad: "dimerso" });
    expect(leido(sal).colores?.principal).toBe((await obtenerPlantilla("dimerso")).datos.colores.acento1);
    await accion({ accion: "identidad", id: ola, identidad: mar });
    await expect(accion({ accion: "identidad", id: sal, identidad: ola })).rejects.toThrow(/identidad/);
    await expect(accion({ accion: "identidad", id: mar, identidad: sal })).rejects.toThrow(/identidad/);
  });

  it("una versión de antes que guarda la lista no las separa, y borrar la marca las suelta", async () => {
    const mar = await crear("Mar", "#4da3ff");
    const ola = await crear("Ola", "#c2410c");
    await accion({ accion: "identidad", id: ola, identidad: mar });
    const archivo = path.join(dir, "negocios.json");
    const l = JSON.parse(fs.readFileSync(archivo, "utf8")) as { negocios: { identidad?: string }[] };
    for (const n of l.negocios) delete n.identidad;
    fs.writeFileSync(archivo, JSON.stringify(l));
    expect(leido(ola).identidad).toBe(mar);
    await accion({ accion: "borrar", id: mar });
    expect(leido(ola).identidad).toBeUndefined();
  });
});

describe("la web de una marca se parece a la que ya tiene", () => {
  const nueva = (id: string) => webs.crearWeb({ negocio: { nombre: leido(id).nombre, preset: "tecnologia", idioma: "es" }, objetivo: "escriban", marca: id });
  const conPagina = (id: string, situacion: "propia" | "en_empresa") => memoria.cambiarMemoria(id, (m) => ({ ...m, pagina: { situacion, url: "https://mar.example", aspecto: ASPECTO } }));

  it("con página: su aspecto y sus palabras; la que comparte su identidad, sólo el aspecto", async () => {
    const mar = await crear("Mar", "#4da3ff");
    const ola = await crear("Ola", "#c2410c", mar);
    await conPagina(mar, "propia");
    await accion({ accion: "identidad", id: ola, identidad: mar });
    const w = await nueva(mar);
    expect(w.estilo).toMatchObject({ conMarca: true, marca: { fondo: "#060b19" } });
    expect(w.secciones.find((s) => s.tipo === "portada")?.datos.titulo).toBe(ASPECTO.titulo);
    const html = await webs.vistaPrevia(w.id);
    for (const c of ["#060b19", "#f1f3f8", "999px", "font-weight:300"]) expect(html).toContain(c);
    expect(await webs.vistaPrevia(w.id, "calido")).not.toContain("#060b19");
    const o = await nueva(ola);
    expect(o.estilo.marca?.fondo).toBe("#060b19");
    expect(JSON.stringify(o.secciones)).not.toContain(ASPECTO.titulo);
  });

  it("lee su página para las secciones; si no se puede leer, la web se crea igual", async () => {
    const mar = await crear("Mar", "#4da3ff");
    await conPagina(mar, "propia");
    const datos = { negocio: { nombre: "Mar", preset: "tecnologia" as const, idioma: "es" }, objetivo: "escriban" as const, marca: mar };
    const b = (titulo: string, mas: object = {}) => ({ fondo: "", tinta: "", portada: false, sobretitulo: "", titulo, texto: "", boton: "", alto: 0, ordenada: false, dudas: false, puntos: [], imagen: null, items: [], ...mas });
    const w = await webs.crearWeb(datos, async (url) => {
      expect(url).toBe("https://mar.example");
      return { bloques: [b("Hola, mar", { portada: true }), b("Qué hacemos", { texto: "Redes." }), b("¿Zarpamos?")], imagenes: {} };
    });
    expect(w.secciones.map((s) => s.tipo)).toEqual(["menu", "portada", "muestra", "llamado", "pie"]);
    expect(w.secciones[1]!.datos.titulo).toBe("Hola, mar");
    const sin = await webs.crearWeb(datos, async () => { throw new Error("sin internet"); });
    expect(sin.secciones.find((s) => s.tipo === "portada")?.datos.titulo).toBe(ASPECTO.titulo);
  });

  it("sin página: los colores de sus videos; y a la IA se le dice que no tiene", async () => {
    const sal = await crear("Sal", "#0e7490");
    await memoria.cambiarMemoria(sal, (m) => ({ ...m, pagina: { situacion: "no_tiene", url: "" } }));
    const realce = (await nueva(sal)).estilo.marca?.realce;
    expect(realce).toBe((await estilo(sal)).colores.acento1);
    expect(JSON.stringify(memoria.contextoNegocio(leido(sal), "guion"))).toContain("Todavía no tiene página");
  });
});

describe("el logo de la web", () => {
  it("si es el nombre escrito a lo ancho, no se repite al lado", async () => {
    fs.mkdirSync(path.join(dir, "marcas-web"), { recursive: true });
    const con = async (caja: string) => {
      fs.writeFileSync(path.join(dir, "marcas-web", "l.svg"), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${caja}"/>`);
      return webs.vistaPrevia((await webs.crearWeb({ negocio: { nombre: "Mar", preset: "tecnologia", idioma: "es" }, objetivo: "escriban", logo: "marcas-web/l.svg" })).id);
    };
    expect(await con("0 0 220 60")).toMatch(/class="marca marca-ancha"[^>]*><img [^>]*alt="Mar"><\/a>/);
    expect(await con("0 0 128 128")).toContain("<span>Mar</span>");
  });
});

describe("cómo se ve una página", () => {
  const cruda = { fondo: "rgb(246, 246, 242)", secciones: [{ color: "rgb(7, 18, 43)", area: 900 }, { color: "rgb(241, 234, 219)", area: 500 }], tinta: "rgb(13, 15, 20)", tenue: "rgb(58, 63, 75)", boton: { fondo: "rgb(7, 18, 43)", tinta: "rgb(245, 239, 226)", radio: "10px", texto: "Hablemos" }, peso: "700", centrada: false, titulo: "Hola", bajada: "" };
  const letras = { titulos: "Inter", texto: "Inter" };
  it("toma como segundo fondo el más usado de la misma familia, no la franja oscura", () => {
    expect(resumirAspecto(cruda, letras, "#f5b301")).toMatchObject({ fondo: "#f6f6f2", superficie: "#f1eadb", tenue: "#3a3f4b", boton: "#07122b", sobreBoton: "#f5efe2", realce: "#f5b301", radio: "10px" });
  });
  it("sin letra que se lea no inventa", () => {
    expect(resumirAspecto({ ...cruda, tinta: "rgb(240, 240, 240)" }, letras)).toBeNull();
  });
});

describe("papelera de identidades", () => {
  const mover = async (slug: string, restaurar = false) => {
    const { DELETE, PATCH } = await import("@/app/api/plantillas/[slug]/route");
    const params = Promise.resolve({ slug });
    return restaurar
      ? PATCH(new Request("http://x", { method: "PATCH", body: JSON.stringify({ accion: "restaurar" }) }), { params })
      : DELETE(new Request("http://x", { method: "DELETE" }), { params });
  };
  const catalogo = async () => (await (await import("@/app/api/plantillas/route")).GET()).json();

  it("retira incluso la de partida, conserva el proyecto y permite recuperarla sin duplicados", async () => {
    const slug = "dimerso";
    const antes = await obtenerPlantilla(slug);
    const video = await db.proyecto.create({ data: { nombre: "Ejemplo", tema: "Ejemplo", formato: "9:16", plantilla: slug, slug: "ejemplo" } });
    try {
      expect((await mover(slug)).status).toBe(200);
      expect((await mover(slug)).status).toBe(200);
      expect(await catalogo()).toMatchObject({ plantillas: [], papelera: [{ slug }] });
      expect(await obtenerPlantilla(slug)).toEqual(antes);
      expect(await db.proyecto.findUnique({ where: { id: video.id } })).toEqual(video);
      expect((await mover(slug, true)).status).toBe(200);
      expect(await catalogo()).toMatchObject({ plantillas: [{ slug, usos: 1 }], papelera: [] });
    } finally {
      await db.proyecto.delete({ where: { id: video.id } });
    }
  });

  it("protege la identidad propia de una marca y conserva las referencias compartidas", async () => {
    const id = await crear("Mar", "#4da3ff");
    await accion({ accion: "identidad", id, identidad: "dimerso" });
    expect((await mover("mi-negocio")).status).toBe(409);
    expect((await mover("inexistente")).status).toBe(404);
    expect((await mover("dimerso")).status).toBe(200);
    expect(leido(id).identidad).toBe("dimerso");
    expect((await estilo(id)).colores).toEqual((await obtenerPlantilla("dimerso")).datos.colores);
    expect(await catalogo()).toMatchObject({ plantillas: [{ negocio: id }], papelera: [{ slug: "dimerso" }] });
  });
});
