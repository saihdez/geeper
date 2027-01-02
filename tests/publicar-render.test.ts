/** Publicar un render en varias cuentas: qué se rechaza, qué se guarda y cuándo se puede repetir. Sólo SQLite temporal. */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";

const dir = mkdtempSync(path.join(tmpdir(), "geeper-publicar-"));
Object.assign(process.env, { GEEPER_DATA: dir, GEEPER_DB: path.join(dir, "publicar.db"), GEEPER_CONFIG: path.join(dir, "config"), GEEPER_CONSOLA_URL: "" });
let db: typeof import("@/lib/db")["db"];
let publicar: typeof import("@/servicios/publicar-render")["publicarRender"];

beforeAll(async () => {
  execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "db", "push"], { stdio: "pipe" });
  db = (await import("@/lib/db")).db;
  publicar = (await import("@/servicios/publicar-render")).publicarRender;
  await db.cuenta.createMany({ data: [
    { id: "yt", red: "youtube", externoId: "yt", usuario: "canal" },
    { id: "ig", red: "instagram", externoId: "ig", usuario: "fotos", alias: "Fotos" },
    { id: "rota", red: "youtube", externoId: "rota", usuario: "rota", estado: "vencida" },
  ] });
  await db.proyecto.create({ data: { id: "p", slug: "p", nombre: "Pan", tema: "t", formato: "9:16", plantilla: "a", versionActual: 1 } });
  const render = { proyectoId: "p", versionNumero: 1, ruta: "renders/p.mp4" };
  await db.render.createMany({ data: [
    { ...render, id: "r", perfil: "shorts-9x16", estado: "aprobado" },
    { ...render, id: "malo", perfil: "shorts-9x16", estado: "rechazado" },
    { ...render, id: "ancho", perfil: "youtube-16x9", estado: "aprobado" },
    { ...render, id: "viejo", perfil: "shorts-9x16", estado: "aprobado", versionNumero: 7 },
  ] });
}, 60_000);

afterAll(async () => {
  await db?.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});

beforeEach(async () => {
  await db.publicacion.deleteMany();
  await db.trabajo.deleteMany();
  await db.sistema.deleteMany();
});

const destino = (cuentaId: string, mas = {}) => ({ cuentaId, titulo: "Pan", descripcion: "Rico", privacidad: "privado", ...mas });
const enviar = (destinos: object[], renderId = "r", origen?: Parameters<typeof publicar>[2]) => publicar("p", { renderId, destinos }, origen);
const manana = () => new Date(Date.now() + 86_400_000).toISOString();

it.each([
  ["cuenta repetida", [destino("yt"), destino("yt")], "r", "Hay una cuenta repetida en los destinos"],
  ["render ajeno", [destino("yt")], "nada", "Ese render no es de este proyecto"],
  ["render rechazado", [destino("yt")], "malo", "Sólo se publica un render aprobado por el QC"],
  ["portada en vertical", [destino("yt", { portada: true })], "r", "La portada como miniatura sólo se usa en videos horizontales de YouTube"],
  ["sin portada elegida", [destino("yt", { portada: true })], "ancho", "Este video no tiene portada elegida: créala en «Portada del video»"],
  ["cuenta que no existe", [destino("nadie")], "r", "No existe la cuenta nadie"],
  ["cuenta vencida", [destino("rota")], "r", "La cuenta rota está «vencida»: reconéctala en Cuentas"],
  ["privacidad ajena a la red", [destino("ig")], "r", "Instagram no admite la privacidad «privado» (Fotos)"],
  ["programar un borrador", [destino("ig", { privacidad: "borrador", programada: manana() })], "r", "Un borrador no sale solo: elige «público» para programarlo en Fotos"],
  ["programar algo público", [destino("yt", { privacidad: "publico", programada: manana() })], "r", "YouTube sólo programa videos privados: elige «privado» para canal"],
  ["hora pasada", [destino("yt", { programada: "2020-01-01T00:00:00Z" })], "r", "La hora programada para canal ya pasó o es demasiado cercana"],
  ["versión anterior", [destino("yt")], "viejo", "Cambió la versión del video. Revisa y confirma la entrega actual."],
])("rechaza %s sin guardar nada", async (_caso, destinos, renderId, mensaje) => {
  await expect(enviar(destinos, renderId)).rejects.toThrow(mensaje);
  expect(await db.publicacion.count() + await db.trabajo.count()).toBe(0);
});

it("encola una subida por cuenta, con la hora programada, y el borrador de Instagram espera sin trabajo", async () => {
  const programada = manana();
  const [yt, ig] = await enviar([destino("yt", { programada }), destino("ig", { privacidad: "borrador" })]);
  expect(yt).toMatchObject({ estado: "pendiente", privacidad: "privado", descripcion: "Rico", programada: new Date(programada), campanaId: null, prevista: null });
  expect(ig).toMatchObject({ estado: "borrador", trabajoId: null });
  const trabajos = await db.trabajo.findMany();
  expect(trabajos).toMatchObject([{ id: yt!.trabajoId, tipo: "publicar.subir", payload: { publicacionId: yt!.id } }]);
  expect(await db.sistema.count({ where: { clave: `publicacion.opciones.${ig!.id}` } })).toBe(1);
});

it("donde la red no programa, el trabajo espera la hora en la fila; en YouTube se sube ya", async () => {
  const programada = manana();
  const [yt, ig] = await enviar([destino("yt", { programada }), destino("ig", { privacidad: "publico", programada })]);
  expect(await db.trabajo.findUnique({ where: { id: ig!.trabajoId! } })).toMatchObject({ estado: "pendiente", noAntesDe: new Date(programada), etapa: expect.stringMatching(/^Programado: sale el /) });
  expect(await db.trabajo.findUnique({ where: { id: yt!.trabajoId! } })).toMatchObject({ noAntesDe: null });
  expect(ig!.programada).toEqual(new Date(programada));
});

it("suma el texto fijo de la cuenta, salvo que el video traiga sus opciones", async () => {
  const { guardarOpciones } = await import("@/servicios/redes/opciones-cuenta");
  await guardarOpciones("yt", { pie: "Síguenos" });
  const [conPie] = await enviar([destino("yt")]);
  expect(conPie!.descripcion).toMatch(/^Rico\s+Síguenos$/);
  await db.publicacion.deleteMany();
  const [propio] = await enviar([destino("yt", { opciones: { pie: "Otro" } })]);
  expect(propio!.descripcion).toBe("Rico");
});

it("sólo confirma la cuenta que se vio", async () => {
  await expect(enviar([destino("yt")], "r", { huellaCuenta: "otra" })).rejects.toThrow("Cambió la cuenta o la privacidad. Confirma otra vez.");
  await expect(enviar([destino("yt"), destino("ig", { privacidad: "publico" })], "r", { huellaCuenta: "x" })).rejects.toThrow("Confirma una cuenta por envío.");
});

it.each([
  ["cancelada", {}, {}, true],
  ["cancelada", { idExterno: "x" }, {}, false],
  ["fallida", {}, { estado: "fallido" }, true],
  ["fallida", {}, { estado: "corriendo" }, false],
  ["fallida", {}, { estado: "fallido", payload: { publicando: true } }, false],
  ["publicada", {}, {}, false],
  ["fallida", { entradaId: "e" }, {}, null],
])("repite una publicación %s %o con trabajo %o: %s", async (estado, pub, trabajo, repite) => {
  const [previa] = await enviar([destino("yt")]);
  await db.publicacion.update({ where: { id: previa!.id }, data: { estado, ...pub } });
  await db.trabajo.update({ where: { id: previa!.trabajoId! }, data: trabajo });
  if (repite) {
    const [nueva] = await enviar([destino("yt")]);
    expect(nueva!.id).not.toBe(previa!.id);
    expect(await db.publicacion.count()).toBe(1);
  } else {
    await expect(enviar([destino("yt")])).rejects.toThrow(repite === null
      ? "Esta entrega ya tiene publicación. Revisa el calendario."
      : `Ya existe una publicación de este render en esa cuenta (estado ${estado})`);
  }
});

it("cambia un borrador de Geeper por otro y limpia sus opciones", async () => {
  const borrador = destino("ig", { privacidad: "borrador" });
  await enviar([borrador]);
  const [nuevo] = await enviar([borrador]);
  expect((await db.sistema.findMany({ where: { clave: { startsWith: "publicacion.opciones." } } })).map((x) => x.clave)).toEqual([`publicacion.opciones.${nuevo!.id}`]);
});
