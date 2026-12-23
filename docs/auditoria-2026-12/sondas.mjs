// Ejecutar desde la raíz con node --import tsx docs/auditoria-2026-12/sondas.mjs
// Observación de contratos. No arranca el worker, no usa credenciales ni publica.
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, utimesSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

// Resolver Prisma y su configuración desde esta copia de Geeper, incluso si se invoca desde otra carpeta.
process.chdir(fileURLToPath(new URL("../../", import.meta.url)));
const cargar = createRequire(import.meta.url);
const temporal = mkdtempSync(join(tmpdir(), "geeper-auditoria-local-"));
const datos = join(temporal, "datos");
const destino = join(temporal, "copia");
mkdirSync(datos);
for (const k of Object.keys(process.env)) if (k.startsWith("GEEPER_")) delete process.env[k];
Object.assign(process.env, {
  GEEPER_CONFIG: join(temporal, "config"), GEEPER_DATA: datos, GEEPER_DB: join(datos, "geeper.db"), GPU_LOCK: join(temporal, "falso.lock"),
  GEEPER_HERRAMIENTAS: join(temporal, "herramientas"), GEEPER_PUENTE: "0", GEEPER_NUBE: "0",
  GEEPER_CONSOLA_URL: "", GEEPER_CONSOLA_SECRETO: "", GEEPER_BUZON: "0", GEEPER_RESPALDO: "",
  PRISMA_HIDE_UPDATE_MESSAGE: "1", HOME: temporal, USERPROFILE: temporal, TZ: "America/Costa_Rica",
});
globalThis.fetch = async () => { throw new Error("La sonda no usa la red"); };
const salida = {};
let db;
try {
  const { dirDatos, rutaBaseDatos } = cargar("../../src/lib/rutas.ts");
  assert.equal(dirDatos(), datos);
  assert.equal(rutaBaseDatos(), join(datos, "geeper.db"));
  execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "db", "push"], { stdio: "pipe" });
  db = cargar("../../src/lib/db.ts").db;
  const { crearCarpetas, guardarProyecto, leerProyecto } = cargar("../../src/lib/almacen.ts");
  const { proyectoDePrueba } = cargar("../../tests/fixtures.ts");
  const { hacerMano, catalogoManos } = cargar("../../src/app/api/asistente/manos-servidor.ts");
  const { POST: editar } = cargar("../../src/app/api/proyectos/[id]/editar/route.ts");
  const { cambiarNegocios } = cargar("../../src/lib/perfil-disco.ts");
  const { guardarMarketing } = cargar("../../src/lib/marketing/disco.ts");
  const { campanaDelMes } = cargar("../../src/lib/marketing/plan.ts");
  const { aprobarFechas, publicarLoQueToca, semanaDelPiloto } = cargar("../../src/servicios/marketing/piloto.ts");
  const { reporteDesdeLaBase } = cargar("../../src/lib/marketing/reporte.ts");
  const { revisionDe, guardarDatos } = cargar("../../src/servicios/anuncios/servicio.ts");
  const { accionMemoria, contextoNegocio } = cargar("../../src/lib/memoria-disco.ts");
  const { guardarOpciones } = cargar("../../src/servicios/redes/opciones-cuenta.ts");
  const { eliminarProyecto } = cargar("../../src/lib/eliminar-proyecto.ts");
  const { respaldar } = cargar("../../src/lib/respaldo.ts");

  async function proyecto(id) {
    const p = { ...proyectoDePrueba(), id };
    await crearCarpetas(id);
    await db.proyecto.create({ data: { id, slug: id, nombre: p.nombre, tema: p.tema, formato: p.formato, plantilla: p.plantilla } });
    await guardarProyecto(id, p, "Primera");
    return p;
  }
  const render = (id) => db.render.create({ data: { proyectoId: id, id: "render-" + id, versionNumero: 1,
    perfil: "shorts-9x16", estado: "aprobado", ruta: "renders/ficticio.mp4" } });
  const aplicar = (id, edicion) => editar(new Request("http://geeper.local/editar", {
    method: "POST", body: JSON.stringify({ edicion }),
  }), { params: Promise.resolve({ id }) });
  const horaDe = (e) => new Date(e.fecha + "T" + e.hora + ":01");
  for (const [i, id] of ["canal-a", "canal-b"].entries()) {
    await db.cuenta.create({ data: { id, red: "youtube", usuario: id, externoId: id, creado: new Date(2020 + i, 0, 1) } });
  }
  const marca = cambiarNegocios({ accion: "guardar", datos: {
    nombre: "Negocio B", preset: "generico", enlace: "https://negocio.example", redes: ["youtube-shorts"],
  } }).negocios[0];
  const marketing = guardarMarketing(marca.id, { cuentas: ["canal-b"], catalogo: [{ id: "pan", nombre: "Pan" }],
    plan: { porSemana: 3, ubicaciones: ["youtube-shorts"], hora: "12:00" } });

  const p = await proyecto("editor");
  await render(p.id);
  const respuestas = await Promise.all([
    aplicar(p.id, { tipo: "renombrar", nombre: "Cambiado" }),
    aplicar(p.id, { tipo: "cambiarFormato", formato: "16:9" }),
  ]);
  const final = await leerProyecto(p.id);
  salida.ediciones = { estados: respuestas.map((r) => r.status), versiones: await db.version.count({ where: { proyectoId: p.id } }),
    nombre: final.nombre, formato: final.formato, conservaAmbas: final.nombre === "Cambiado" && final.formato === "16:9" };
  if (final.formato !== "16:9") assert.ok((await aplicar(p.id, { tipo: "cambiarFormato", formato: "16:9" })).ok);
  const catalogo = await catalogoManos();
  let error = null;
  try { await hacerMano("video.publicar", { red: "youtube", privacidad: "privado" }, p.id); }
  catch (e) { error = e.message; }
  const pub = await db.publicacion.findFirst({ where: { proyectoId: p.id } });
  salida.asistente = { canalesConectados: await db.cuenta.count(), opciones: catalogo.cuentas.map((c) => c.nombre),
    canalDeLaMarcaActiva: marketing.cuentas, elegido: pub?.cuentaId, versionActual: (await db.proyecto.findUnique({ where: { id: p.id } })).versionActual,
    versionEncolada: pub && (await db.render.findUnique({ where: { id: pub.renderId } })).versionNumero, error };

  const inicio = "2030-01-07";
  const pedido = { inicio };
  await accionMemoria(marca.id, { accion: "pagina", pagina: { situacion: "no_tiene", url: "" } });
  const conWeb = guardarMarketing(marca.id, { ...marketing, web: { url: "https://nueva.example/" } });
  const mes = campanaDelMes(marca, conWeb, pedido);
  salida.web = { destino: mes.datos.brief.destino, datoParaElGuion: contextoNegocio(marca, "guion")?.datos.pagina_web };
  const varios = campanaDelMes(marca, { ...conWeb, catalogo: [
    { ...marketing.catalogo[0], enlace: "https://nueva.example/pan" },
    { ...marketing.catalogo[0], id: "cafe", nombre: "Café", enlace: "https://nueva.example/cafe" },
  ] }, pedido);
  salida.productos = { conceptos: varios.datos.conceptos.length, destino: varios.datos.brief.destino,
    productoEnBrief: varios.datos.brief.productoNegocio };
  const verFechas = (n) => campanaDelMes(marca, { ...marketing, plan: { ...marketing.plan, porSemana: n } }, pedido).datos.calendario.length;
  salida.frecuencia = { solicitadasPorSemana: 10, fechasEnCuatroSemanas: verFechas(10) };
  const agendar = async (id, plan) => {
    await proyecto(id);
    await render(id);
    plan.datos.conceptos[0].proyectoId = id;
    await db.campana.create({ data: { ...plan, id } });
    return aprobarFechas(plan.datos.calendario.map((e) => ({ entradaId: e.id, campanaId: id, cuentaId: "canal-b" })), new Date("2029-12-01T09:00"));
  };
  await guardarOpciones("canal-b", { privacidad: "privado" });
  const aprobacion = await agendar("mes", mes);
  const rev = await revisionDe(mes.datos);
  salida.revisionComercial = { controlDeAnuncios: rev.conceptos[0].video.find((x) => x.id === "licencias")?.estado,
    aceptadasPorPiloto: aprobacion.aprobadas };
  await guardarOpciones("canal-b", { privacidad: "publico" });
  let nuevas = 0;
  for (const e of mes.datos.calendario) {
    nuevas += await publicarLoQueToca(horaDe(e));
    // Simular confirmación local satisfactoria sin ningún proveedor externo.
    await db.publicacion.updateMany({ where: { proyectoId: "mes", estado: "pendiente" },
      data: { estado: "publicada", publicadaEn: horaDe(e), vistas: 100 } });
    await db.trabajo.updateMany({ where: { proyectoId: "mes" }, data: { estado: "hecho" } });
  }
  const c = await db.campana.findUnique({ where: { id: "mes" } });
  const fechas = c.datos.calendario;
  const semana = await semanaDelPiloto("2030-01-07", "2030-02-03", new Date("2030-02-20T00:00"));
  const real = await db.publicacion.findFirst({ where: { proyectoId: "mes" } });
  salida.calendario = { fechas: fechas.length, ...aprobacion, nuevas, distintas: new Set(fechas.map((e) => e.publicacionId).filter(Boolean)).size,
    aparecenPublicadas: semana.filter((f) => f.estado === "publicada").length, privacidadAlAprobar: "privado",
    privacidadEnAprobacion: fechas[0].aprobada.privacidad ?? null, privacidadEnCola: real?.privacidad };
  await db.publicacion.updateMany({ where: { proyectoId: "mes" }, data: { estado: "procesando", publicadaEn: null } });
  const enProceso = await semanaDelPiloto("2030-01-07", "2030-02-03", new Date("2030-02-20T00:00"));
  salida.calendario.publicadasMientrasProcesa = enProceso.filter((f) => f.estado === "publicada").length;
  await db.publicacion.updateMany({ where: { proyectoId: "mes" }, data: { estado: "fallida", publicadaEn: null, programada: null, vistas: null } });
  const reporte = await reporteDesdeLaBase(marca.id, "2030-01");
  salida.reporte = { fallidasEnBaseSinFecha: await db.publicacion.count({ where: { proyectoId: "mes", estado: "fallida" } }),
    fallidasEnReporte: reporte.fallidas, pendientes: reporte.pendientes, planeadas: reporte.campanas[0].planeadas };

  // Un render nuevo termina entre ver la semana y pulsar Aprobar. El formulario sólo envía el id de la cuenta.
  const reemplazo = campanaDelMes(marca, marketing, { inicio: "2030-07-01" });
  reemplazo.datos.calendario = reemplazo.datos.calendario.slice(0, 1);
  const previo = await proyecto("cambio");
  await render("cambio");
  reemplazo.datos.conceptos[0].proyectoId = "cambio";
  await db.campana.create({ data: { ...reemplazo, id: "cambio" } });
  const entradaCambio = reemplazo.datos.calendario[0];
  const mostrada = (await semanaDelPiloto(entradaCambio.fecha, entradaCambio.fecha, new Date("2029-12-01"))).find(f => f.campanaId === "cambio");
  await guardarProyecto("cambio", { ...previo, nombre: "Versión 2" }, "Cambio de otra pestaña");
  await db.render.create({ data: { proyectoId: "cambio", id: "render-nuevo", versionNumero: 2,
    perfil: "shorts-9x16", estado: "aprobado", ruta: "renders/nuevo.mp4" } });
  await aprobarFechas([{ campanaId: "cambio", entradaId: entradaCambio.id, cuentaId: "canal-b" }], new Date("2029-12-01"));
  const aprobada = (await db.campana.findUnique({ where: { id: "cambio" } })).datos.calendario[0].aprobada;
  salida.cambioDeRender = { enPantalla: mostrada.renderId, aprobado: aprobada?.renderId };

  // Simular una escritura fallida después de compilar una web y antes de reemplazar el ZIP.
  const { crearWeb, cambiarWeb, dirWeb, leerWeb, NuevaWeb } = cargar("../../src/servicios/webs/disco.ts");
  const sitio = await crearWeb(NuevaWeb.parse({ negocio: { nombre: "Tienda anterior" }, objetivo: "escriban" }));
  const zip = join(dirWeb(sitio.id), "sitio.zip");
  const anterior = readFileSync(zip);
  const archivos = cargar("node:fs/promises");
  const renombrar = archivos.rename;
  let fallo = null;
  try {
    archivos.rename = async (desde, hasta) => {
      if (hasta === zip) throw new Error("Fallo de escritura simulado");
      return renombrar(desde, hasta);
    };
    await cambiarWeb(sitio.id, { accion: "negocio", negocio: { ...sitio.negocio, nombre: "Tienda nueva" } });
  } catch (e) { fallo = e.message; }
  finally { archivos.rename = renombrar; }
  salida.zip = { fallo, nombreEnWeb: (await leerWeb(sitio.id)).negocio.nombre, zipAnterior: anterior.equals(readFileSync(zip)) };

  // La plantilla de lanzamiento incluye una tarea que consiste en mirar resultados.
  const predefinida = campanaDelMes(marca, { ...marketing, productoDimerso: "farol" }, { inicio: "2030-06-03" });
  const tarea = predefinida.datos.calendario.find((e) => e.nota.startsWith("Revisión:"));
  if (tarea) {
    predefinida.datos.conceptos.find((c) => c.id === tarea.conceptoId).proyectoId = "mes";
    await db.campana.create({ data: { ...predefinida, id: "revision" } });
    const f = (await semanaDelPiloto(tarea.fecha, tarea.fecha, new Date("2030-05-01"))).find((x) => x.entradaId === tarea.id && x.campanaId === "revision");
    salida.tareaInterna = { estado: f?.estado, textoParaPublicar: f?.descripcion.split(".")[0] };
  }

  // Una pestaña de la campaña conserva la foto anterior a una revocación.
  const desactualizado = campanaDelMes(marca, marketing, { inicio: "2030-05-06" });
  desactualizado.datos.calendario = desactualizado.datos.calendario.slice(0, 1);
  await agendar("pestana", desactualizado);
  const guardada = (await db.campana.findUnique({ where: { id: "pestana" } })).datos;
  await aprobarFechas([{ campanaId: "pestana", entradaId: guardada.calendario[0].id, cuentaId: null }]);
  const revocada = (await db.campana.findUnique({ where: { id: "pestana" } })).datos;
  guardada.brief.marca = "Negocio B modificado";
  await guardarDatos("pestana", { datos: guardada });
  const trasGuardar = (await db.campana.findUnique({ where: { id: "pestana" } })).datos;
  salida.revocacion = { retirada: !revocada.calendario[0].aprobada, reapareceAlGuardar: !!trasGuardar.calendario[0].aprobada };
  const otro = campanaDelMes(marca, marketing, { inicio: "2030-03-04" });
  otro.datos.calendario = otro.datos.calendario.slice(0, 1);
  await agendar("pausa", otro);
  guardarMarketing(marca.id, { ...marketing, piloto: { activo: false } });
  const hora = horaDe(otro.datos.calendario[0]);
  const enPausa = await publicarLoQueToca(hora);
  cambiarNegocios({ accion: "borrar", id: marca.id });
  salida.pausa = { enPausa, alEliminarLaMarca: await publicarLoQueToca(hora) };

  await db.trabajo.create({ data: { proyectoId: "mes", tipo: "render.entregar", motor: "render", estado: "pausado", payload: {} } });
  let errorBorrado = null;
  try { await eliminarProyecto("mes"); } catch (e) { errorBorrado = e.message; }
  salida.papelera = { errorBorrado, versionesRestantes: await db.version.count({ where: { proyectoId: "mes" } }),
    publicacionesRestantes: await db.publicacion.count({ where: { proyectoId: "mes" } }),
    conceptoApuntaA: (await db.campana.findUnique({ where: { id: "mes" } })).datos.conceptos[0].proyectoId };

  const { guardarInvitacion, dirInvitacion } = cargar("../../src/lib/invitaciones/construir.ts");
  const { Entrada, Invitacion } = cargar("../../src/lib/invitaciones/esquema.ts");
  const entrada = Entrada.parse({ tipo: "boda", nombres: "A y B", fecha: "2099-07-12", hora: "18:00",
    zona: "America/Costa_Rica", lugar: { nombre: "Salón" }, whatsapp: "50688888888" });
  const slug = "boda-a-b-abc123";
  const inv = Invitacion.parse({ ...entrada, version: 1, slug, creada: "x", actualizada: "x", plantilla: "vino-oro",
    musica: { tipo: "archivo", archivo: "musica.mp3" } });
  const carpeta = dirInvitacion(slug);
  mkdirSync(carpeta, { recursive: true });
  writeFileSync(join(carpeta, "invitacion.json"), JSON.stringify(inv));
  writeFileSync(join(carpeta, "musica.mp3"), "Muestra desechable");
  let rechazo = null;
  try { await guardarInvitacion({ ...entrada, plantilla: "tema" }, { quitarAudio: true }, slug); }
  catch (e) { rechazo = e.message; }
  salida.invitacion = { rechazo, audioEnJson: JSON.parse(readFileSync(join(carpeta, "invitacion.json"), "utf8")).musica.tipo,
    archivoConservado: cargar("node:fs").existsSync(join(carpeta, "musica.mp3")) };

  const marcaTiempo = (archivo, valor, ms) => {
    writeFileSync(archivo, valor);
    utimesSync(archivo, 1900000000 + ms / 1000, 1900000000 + ms / 1000);
  };
  const prueba = join(datos, "ejemplo.json");
  const copiar = (dia) => respaldar({ datos, destino, ahora: new Date(2030, 0, dia), vaciar: (sql) => db.$executeRawUnsafe(sql) });
  marcaTiempo(prueba, '{"v":1}', 100);
  await copiar(1);
  marcaTiempo(prueba, '{"v":2}', 700);
  const res = await copiar(2);
  assert.ok(res.copia, res.error ?? "No se creó la segunda copia");
  salida.respaldo = { actual: JSON.parse(readFileSync(prueba, "utf8")), segundaCopia: JSON.parse(readFileSync(join(res.copia.ruta, "ejemplo.json"), "utf8")) };
  console.log(JSON.stringify(salida, null, 2));
} finally {
  await db?.$disconnect();
  rmSync(temporal, { recursive: true, force: true });
}
