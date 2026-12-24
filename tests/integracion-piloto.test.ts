/** Sólo SQLite temporal, sin worker, credenciales ni llamadas a redes. */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { proyectoDePrueba } from "./fixtures";
import { DatosCampana } from "@/lib/anuncios/esquema";

const dir = mkdtempSync(path.join(tmpdir(), "geeper-piloto-"));
Object.assign(process.env, { GEEPER_DATA: dir, GEEPER_DB: path.join(dir, "piloto.db"), GEEPER_CONFIG: path.join(dir, "config"), GEEPER_CONSOLA_URL: "" });
let db: typeof import("@/lib/db")["db"];
let piloto: typeof import("@/servicios/marketing/piloto");
let guardar: typeof import("@/servicios/anuncios/servicio")["guardarDatos"];
let negocio: string;
const dia = "2031-04-02";
const antes = new Date(dia + "T10:00:00");
const ahora = new Date(dia + "T12:00:01");

beforeAll(async () => {
  execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "db", "push"], { stdio: "pipe" });
  db = (await import("@/lib/db")).db;
  piloto = await import("@/servicios/marketing/piloto");
  guardar = (await import("@/servicios/anuncios/servicio")).guardarDatos;
  for (const id of ["canal", "otro"]) await db.cuenta.create({ data: { id, red: "youtube", externoId: id, usuario: id } });
  negocio = (await import("@/lib/perfil-disco")).cambiarNegocios({ accion: "guardar", datos: { nombre: "Panadería", preset: "generico", enlace: "https://ejemplo.test", redes: ["youtube-shorts"] } }).negocios[0]!.id;
  (await import("@/lib/marketing/disco")).guardarMarketing(negocio, { cuentas: ["canal"] });
}, 60_000);

afterAll(async () => {
  await db?.$disconnect();
  rmSync(dir, { recursive: true, force: true });
});

async function preparar(id: string, comercial = true) {
  const { crearCarpetas, guardarProyecto } = await import("@/lib/almacen");
  const p = { ...proyectoDePrueba(), id, comercial, plataformas: ["youtube" as const] };
  await crearCarpetas(id);
  await db.proyecto.create({ data: { id, slug: id, nombre: p.nombre, tema: p.tema, formato: p.formato, plantilla: p.plantilla, negocioId: negocio } });
  await guardarProyecto(id, p, "Primera");
  await db.render.create({ data: { proyectoId: id, id: "r-" + id, versionNumero: 1, perfil: "shorts-9x16", estado: "aprobado", ruta: "renders/prueba.mp4",
    informeQc: { reglas: [{ id: "licencias", ok: true }, { id: "zonas-seguras", ok: true }] } } });
  const datos = DatosCampana.parse({ brief: { negocioId: negocio, ubicaciones: ["youtube-shorts"] },
    conceptos: [{ id: "idea", nombre: "Pan", proyectoId: id, ubicaciones: ["youtube-shorts"] }],
    calendario: ["a", "b"].map((e) => ({ id: e, conceptoId: "idea", ubicacion: "youtube-shorts", fecha: dia, hora: "12:00" })) });
  await db.campana.create({ data: { id, nombre: id, datos } });
  const fila = (await piloto.semanaDelPiloto(dia, dia, antes)).find((f) => f.campanaId === id)!;
  return { campanaId: id, entradaId: "a", cuentaId: "canal", renderId: fila.renderId, sello: fila.cuentas[0]?.sello };
}

it("bloquea un anuncio sin control comercial por el piloto y la publicación manual", async () => {
  const a = await preparar("licencia", false);
  const vistas = (await piloto.semanaDelPiloto(dia, dia, antes)).filter((f) => f.campanaId === "licencia");
  expect(vistas.every((f) => f.estado === "revisar" && f.error.includes("comercial"))).toBe(true);
  await expect(piloto.aprobarFechas([a], antes)).rejects.toThrow(/comercial/i);
  const { publicarRender } = await import("@/servicios/publicar-render");
  await expect(publicarRender("licencia", { renderId: a.renderId, destinos: [{ cuentaId: "canal", titulo: "Pan", descripcion: "", privacidad: "privado" }] })).rejects.toThrow(/comercial/i);
});

it("rechaza la entrega reemplazada aunque sea de la misma versión", async () => {
  const a = await preparar("otra");
  const r = await db.render.findUniqueOrThrow({ where: { id: a.renderId! } });
  await db.render.create({ data: { ...r, informeQc: {}, id: "otra-nueva", creado: new Date(Date.now() + 1000) } });
  await expect(piloto.aprobarFechas([a], antes)).rejects.toThrow(/cambi|revis/i);
});

it("una copia antigua no repone el permiso retirado", async () => {
  const a = await preparar("revocada");
  await piloto.aprobarFechas([a], antes);
  const copia = await db.campana.findUniqueOrThrow({ where: { id: a.campanaId } });
  await piloto.aprobarFechas([{ ...a, cuentaId: null }], antes);
  await guardar(copia.id, { datos: copia.datos });
  expect(await piloto.publicarLoQueToca(ahora)).toBe(0);
});

it("cambiar la privacidad o editar el plan exige una nueva decisión", async () => {
  const { guardarOpciones } = await import("@/servicios/redes/opciones-cuenta");
  await guardarOpciones("canal", { privacidad: "privado" });
  const a = await preparar("privacidad");
  await piloto.aprobarFechas([a], antes);
  await guardarOpciones("canal", { privacidad: "publico" });
  expect(await piloto.publicarLoQueToca(ahora)).toBe(0);
  const b = await preparar("editar");
  await piloto.aprobarFechas([b], antes);
  const original = await db.campana.findUniqueOrThrow({ where: { id: b.campanaId } });
  const datos = DatosCampana.parse(original.datos);
  datos.calendario[0]!.nota = "Otro enlace";
  await guardar(original.id, { datos });
  expect(await piloto.publicarLoQueToca(ahora)).toBe(0);
});

it("impide compartir envío, dos workers producen un solo trabajo y distingue el estado real", async () => {
  const a = await preparar("unica");
  await piloto.aprobarFechas([a], antes);
  await expect(piloto.aprobarFechas([{ ...a, entradaId: "b" }], antes)).rejects.toThrow(/cuenta|otra fecha/i);
  const n = await Promise.all([piloto.publicarLoQueToca(ahora), piloto.publicarLoQueToca(ahora)]);
  expect(n[0]! + n[1]!).toBe(1);
  const pub = await db.publicacion.findFirstOrThrow({ where: { proyectoId: a.campanaId } });
  expect(pub).toMatchObject({ negocioId: negocio, campanaId: a.campanaId, entradaId: "a", prevista: new Date(dia + "T12:00:00") });
  for (const estado of ["procesando", "cancelada", "publicada"]) {
    await db.publicacion.update({ where: { id: pub.id }, data: { estado } });
    const fechas = await piloto.semanaDelPiloto(dia, dia, ahora);
    expect(fechas.find((f) => f.campanaId === a.campanaId && f.entradaId === "a")?.estado).toBe(estado);
  }
});

it("el asistente pregunta entre dos canales y sólo acepta la versión confirmada", async () => {
  const { catalogoManos, revisarEnvio, hacerMano } = await import("@/app/api/asistente/manos-servidor");
  const { entenderPedido } = await import("@/lib/manos");
  const c = await catalogoManos();
  expect(c.cuentas.map((x) => x.id).sort()).toEqual(["canal", "otro"]);
  expect(entenderPedido("publícalo en YouTube", c, { hayVideo: true })[0]?.faltan).toContain("red");
  const p = "asistente";
  await db.proyecto.create({ data: { id: p, slug: p, nombre: "Final", tema: "t", formato: "9:16", plantilla: "a", versionActual: 2 } });
  const crear = (versionNumero: number) => db.render.create({ data: { proyectoId: p, versionNumero, perfil: "shorts-9x16", estado: "aprobado", ruta: "prueba.mp4" } });
  await crear(1);
  const datos = { red: "otro", privacidad: "privado" };
  await expect(revisarEnvio(datos, p)).rejects.toThrow(/final aprobada/);
  const visto = await crear(2);
  const { confirmacion, pregunta } = await revisarEnvio(datos, p);
  expect(pregunta).toContain("versión 2");
  expect(pregunta).toContain("otro");
  await expect(hacerMano("video.publicar", { ...datos, red: "canal", confirmacion }, p)).rejects.toThrow(/confirma/);
  await hacerMano("video.publicar", { ...datos, confirmacion }, p);
  expect(await db.publicacion.findMany({ where: { proyectoId: p } })).toMatchObject([{ cuentaId: "otro", renderId: visto.id, privacidad: "privado" }]);
});

it("la pausa y la ausencia del negocio impiden el despacho", async () => {
  const a = await preparar("pausada");
  await piloto.aprobarFechas([a], antes);
  (await import("@/lib/marketing/disco")).guardarMarketing(negocio, { cuentas: ["canal"], piloto: { activo: false } });
  expect(await piloto.publicarLoQueToca(ahora)).toBe(0);
  (await import("@/lib/perfil-disco")).cambiarNegocios({ accion: "borrar", id: negocio });
  expect(await piloto.publicarLoQueToca(ahora)).toBe(0);
});

it("dos ediciones compatibles conservan sus cambios y un cliente desactualizado recibe conflicto", async () => {
  const { POST } = await import("@/app/api/proyectos/[id]/editar/route");
  const { crearCarpetas, guardarProyecto, leerProyecto } = await import("@/lib/almacen");
  const id = "editor";
  const p = { ...proyectoDePrueba(), id };
  await crearCarpetas(id);
  await db.proyecto.create({ data: { id, slug: id, nombre: p.nombre, tema: p.tema, formato: p.formato, plantilla: p.plantilla } });
  await guardarProyecto(id, p, "Primera");
  const editar = (edicion: object, version?: number) => POST(new Request("http://geeper.local/editar", {
    method: "POST", body: JSON.stringify({ edicion, version }),
  }), { params: Promise.resolve({ id }) });
  const r = await Promise.all([editar({ tipo: "renombrar", nombre: "Final" }), editar({ tipo: "cambiarFormato", formato: "16:9" })]);
  expect(r.map((x) => x.status)).toEqual([200, 200]);
  expect((await editar({ tipo: "renombrar", nombre: "Anterior" }, 1)).status).toBe(409);
  expect(await leerProyecto(id)).toMatchObject({ nombre: "Final", formato: "16:9" });
});

it("si falla la plantilla tras quitar audio, conserva el archivo y los datos anteriores", async () => {
  const { guardarInvitacion, dirInvitacion } = await import("@/lib/invitaciones/construir");
  const { Entrada, Invitacion } = await import("@/lib/invitaciones/esquema");
  const entrada = Entrada.parse({ tipo: "boda", nombres: "A y B", fecha: "2099-07-12", hora: "18:00",
    zona: "America/Costa_Rica", lugar: { nombre: "Salón" }, whatsapp: "50688888888" });
  const slug = "boda-a-b-abc123";
  const inv = Invitacion.parse({ ...entrada, version: 1, slug, creada: "x", actualizada: "x", plantilla: "vino-oro",
    musica: { tipo: "archivo", archivo: "musica.mp3" } });
  const carpeta = dirInvitacion(slug);
  mkdirSync(carpeta, { recursive: true });
  writeFileSync(path.join(carpeta, "invitacion.json"), JSON.stringify(inv));
  writeFileSync(path.join(carpeta, "musica.mp3"), "muestra");
  await expect(guardarInvitacion({ ...entrada, plantilla: "tema" }, { quitarAudio: true }, slug)).rejects.toThrow();
  expect(readFileSync(path.join(carpeta, "musica.mp3"), "utf8")).toBe("muestra");
  expect(JSON.parse(readFileSync(path.join(carpeta, "invitacion.json"), "utf8"))).toEqual(inv);
});

it("recupera dos versiones del mismo tamaño y segundo en copias sucesivas", async () => {
  const { respaldar } = await import("@/lib/respaldo");
  const datos = path.join(dir, "fuente");
  mkdirSync(datos);
  const prueba = path.join(datos, "ejemplo.json");
  const copias: string[] = [];
  for (const dia of [1, 2]) {
    writeFileSync(prueba, JSON.stringify({ dia }));
    utimesSync(prueba, 1900000000, 1900000000);
    const res = await respaldar({ datos, destino: path.join(dir, "copias"), ahora: new Date(2030, 0, dia) });
    expect(res.copia, res.error ?? undefined).toBeTruthy();
    copias.push(path.join(res.copia!.ruta, "ejemplo.json"));
  }
  expect(copias.map((archivo) => JSON.parse(readFileSync(archivo, "utf8")))).toEqual([{ dia: 1 }, { dia: 2 }]);
});
