/**
 * Mandar trabajo propio a otra PC del equipo (docs/PLAN-COMPUTADORAS.md). El trabajo sigue siendo una fila de esta base,
 * reclamada por este worker: cancelar, pausar y los leases funcionan igual. Sólo cambia dónde corre.
 *
 * Esta PC toma primero lo suyo; a las otras va lo que tendría que esperar su turno aquí.
 */
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { escribirAtomico, existe, jsonEstable, sha256Archivo, sha256Texto } from "@/lib/archivos";
import { Espera, guardarPayload, Interrumpido, type Payload } from "@/lib/cola";
import { db } from "@/lib/db";
import { exigirEspacio } from "@/lib/espacio";
import { AvanceEncargo, firmaMotor, REPARTIBLES, ResultadoEncargo, type ArchivoAjeno, type Encargo } from "@/lib/pcs";
import { obtenerPlantilla } from "@/lib/plantillas";
import { logoPermitido } from "@/lib/plantillas-rutas";
import { versionDeProyecto, type ResultadoRender } from "@/lib/render";
import { pedir, Rechazo, SinRespuesta } from "@/servicios/pcs/cliente";
import { leerEquipo, type Equipo } from "@/servicios/pcs/disco";
import { mejorPara, type Companera } from "@/servicios/pcs/equipo";
import type { Herramientas, Salida, Trabajo } from "./ejecutores";

/** Cuánto se espera a una PC que dejó de contestar a mitad: un corte corto de red no pierde el trabajo. */
const SIN_RED_MS = Number(process.env.GEEPER_PCS_SIN_RED_MS) || 2 * 60_000;
const PREGUNTAR_MS = 2000;
/** Después de un tropiezo, esa PC descansa este rato. */
const DESCANSO_MS = 10 * 60_000;

const descansan = new Map<string, number>();

/** Con esta marca, un trabajo que otra PC no pudo hacer no vuelve a salir de aquí. */
const SOLO_AQUI = "soloAqui";
export const puedeSalir = (t: { tipo: string; payload: unknown }) => (REPARTIBLES as readonly string[]).includes(t.tipo) && (t.payload as Payload | null)?.[SOLO_AQUI] !== true;

/** Una PC libre para lo que espera aquí, o null. No usa la red si no hay nada que repartir. */
export async function pcParaLoQueEspera(motorOcupado: (motor: string) => boolean, enUso: ReadonlySet<string>): Promise<{ pc: Companera; motor: string } | null> {
  const e = leerEquipo();
  if (!e?.repartir) return null;
  const esperan = await db.trabajo.findMany({
    where: { tipo: { in: [...REPARTIBLES] }, estado: "pendiente", OR: [{ noAntesDe: null }, { noAntesDe: { lte: new Date() } }] },
    orderBy: [{ prioridad: "desc" }, { creado: "asc" }], take: 20, select: { tipo: true, motor: true, payload: true },
  });
  const t = esperan.find((x) => motorOcupado(x.motor) && puedeSalir(x));
  if (!t) return null;
  const ahora = Date.now();
  const evitar = new Set([...enUso, ...[...descansan].filter(([, hasta]) => hasta > ahora).map(([id]) => id)]);
  const pc = await mejorPara(e, t.tipo as (typeof REPARTIBLES)[number], evitar);
  return pc && { pc, motor: t.motor };
}

// ---------- El pedido ----------

interface Preparado { encargo: Encargo; /** De cada huella, dónde está aquí. */ donde: Map<string, string>; dir: string; numero: number; huellaPlantilla: string; plantilla: string }

async function preparar(t: Trabajo, dir: string): Promise<Preparado> {
  const { numero, p } = await versionDeProyecto(t.proyectoId!, typeof t.payload.version === "number" ? t.payload.version : undefined);
  const fila = await db.proyecto.findUniqueOrThrow({ where: { id: t.proyectoId! } });
  const plantilla = await obtenerPlantilla(p.plantilla);
  const donde = new Map<string, string>();
  const describir = async (abs: string, ruta: string): Promise<ArchivoAjeno> => {
    const sha = await sha256Archivo(abs);
    donde.set(sha, abs);
    return { ruta, sha, bytes: (await fs.stat(abs)).size };
  };
  const archivos: ArchivoAjeno[] = [];
  for (const ruta of new Set(Object.values(p.assets).map((a) => a.ruta))) {
    const abs = path.join(dir, ruta);
    // Uno que ya no está puede no usarse: si se usa, lo dice el render.
    if (await existe(abs)) archivos.push(await describir(abs, ruta));
  }
  const logo = plantilla.datos.marca.logo;
  return {
    donde, dir, numero, plantilla: p.plantilla, huellaPlantilla: sha256Texto(jsonEstable(plantilla.datos)),
    encargo: {
      id: t.id, tipo: "render.entregar", motor: firmaMotor(), nombre: fila.nombre, formato: p.formato, version: numero, proyecto: JSON.stringify(p),
      plantilla: { nombre: plantilla.nombre, datos: plantilla.datos },
      logo: logo && logoPermitido(logo) && (await existe(logo)) ? await describir(logo, `logo/logo${path.extname(logo).toLowerCase()}`) : null,
      archivos,
    },
  };
}

// ---------- Lo que vuelve ----------

/** Trae los archivos, comprueba cada huella y deja el render como si se hubiera hecho aquí. */
async function recoger(t: Trabajo, h: Herramientas, x: Preparado, llamar: Llamar): Promise<ResultadoRender> {
  const r = ResultadoEncargo.parse(await llamar(`/pcs/v1/trabajos/${t.id}/salidas`));
  const video = r.archivos.find((a) => a.ruta === r.render.ruta);
  if (!video || (r.render.hash && r.render.hash !== video.sha)) throw new SinRespuesta("El resultado llegó sin su video");
  await exigirEspacio(x.dir, r.archivos.reduce((s, a) => s + a.bytes, 0), "guardar este video");
  const tmp = path.join(x.dir, "build", `de-otra-pc-${randomUUID()}`);
  try {
    for (const [i, a] of r.archivos.entries()) {
      await h.etapa("Trayendo el video terminado", 0.95 + (0.04 * i) / r.archivos.length);
      await llamar(`/pcs/v1/trabajos/${t.id}/salidas/${i}`, { bajar: { archivo: path.join(tmp, ...a.ruta.split("/")), sha: a.sha }, ms: 30_000 });
    }
    for (const a of r.archivos) {
      const destino = path.join(x.dir, ...a.ruta.split("/"));
      await fs.mkdir(path.dirname(destino), { recursive: true });
      await fs.rename(path.join(tmp, ...a.ruta.split("/")), destino);
    }
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
  // La otra PC trabajó con una copia de la plantilla con otro nombre: aquí va la de verdad.
  const entrega = { ...(r.render.informeQc.entrega as object | undefined), plantilla: x.plantilla, huellaPlantilla: x.huellaPlantilla };
  const informeQc = { ...r.render.informeQc, entrega };
  await escribirAtomico(path.join(x.dir, ...r.render.ruta.replace(/\.mp4$/, ".qc.json").split("/")), JSON.stringify(informeQc, null, 2));
  h.signal.throwIfAborted();
  const aprobado = r.render.estado === "aprobado";
  await db.render.create({ data: { ...r.render, informeQc: informeQc as object, proyectoId: t.proyectoId!, versionNumero: x.numero, trabajoId: t.id } });
  await db.proyecto.updateMany({ where: { id: t.proyectoId!, versionActual: x.numero, estado: { not: "papelera" } }, data: { estado: aprobado ? "entregado" : "qc" } });
  return { renderId: r.render.id, ruta: path.join(x.dir, ...r.render.ruta.split("/")), aprobado, gpu: r.gpu, segundos: r.render.segundos };
}

type Llamar = (ruta: string, op?: Parameters<typeof pedir>[2]) => Promise<unknown>;

const dormir = (ms: number, signal: AbortSignal) => new Promise<void>((ok) => {
  const listo = () => { clearTimeout(reloj); signal.removeEventListener("abort", listo); ok(); };
  const reloj = setTimeout(listo, ms);
  signal.addEventListener("abort", listo, { once: true });
});

/**
 * Corre el trabajo en `pc` y devuelve lo mismo que su ejecutor.
 * - Si no llegó a empezar allá, o allá dio error, vuelve a la fila y se hace aquí.
 * - Si esa PC se apagó con el trabajo a mitad, queda «interrumpido»: lo de tarjeta nunca se repite solo.
 */
export async function correrEnOtraPc(pc: Companera, t: Trabajo, h: Herramientas, equipo: Equipo | null = leerEquipo()): Promise<Salida> {
  const { nombre, id } = pc.ficha;
  if (!equipo) throw new Espera(new Date(), "En cola");
  const firma = { equipo, para: id };
  const llamar: Llamar = (ruta, op = {}) => pedir(pc.direccion, ruta, { firma, signal: h.signal, ms: 15_000, ...op });
  const volver = (motivo: string): Espera => {
    h.log(`${nombre}: ${motivo}. Se hace en esta PC`);
    descansan.set(id, Date.now() + DESCANSO_MS);
    return new Espera(new Date(), "En cola");
  };
  const motivoDe = (e: unknown) => (e instanceof Error && e.message ? e.message : "no contestó");

  let empezo = false;
  try {
    try {
      await h.etapa(`Enviando a ${nombre}`, 0.01);
      const x = await preparar(t, h.dir);
      const { faltan } = z.object({ faltan: z.array(z.string()) }).parse(await llamar("/pcs/v1/trabajos", { metodo: "POST", cuerpo: x.encargo, ms: 30_000 }));
      const porMandar = [...x.encargo.archivos, ...(x.encargo.logo ? [x.encargo.logo] : [])].filter((a, i, todos) => faltan.includes(a.sha) && todos.findIndex((b) => b.sha === a.sha) === i);
      const total = porMandar.reduce((s, a) => s + a.bytes, 0);
      h.log(`Se hace en ${nombre}: ${porMandar.length} archivo(s) por enviar, ${(total / 1e6).toFixed(0)} MB`);
      let van = 0;
      for (const a of porMandar) {
        await llamar(`/pcs/v1/archivos/${a.sha}`, { metodo: "PUT", subir: { archivo: x.donde.get(a.sha)!, sha: a.sha, bytes: a.bytes }, ms: 60_000 });
        van += a.bytes;
        await h.etapa(`Enviando a ${nombre}`, 0.01 + 0.04 * (van / Math.max(1, total)));
      }
      // Desde aquí puede haber empezado aunque la respuesta no llegue.
      empezo = true;
      await llamar(`/pcs/v1/trabajos/${t.id}/empezar`, { metodo: "POST", ms: 30_000 });
      return await seguir(x);
    } catch (e) {
      if (h.signal.aborted || e instanceof Espera || e instanceof Interrumpido) throw e;
      if (empezo && !(e instanceof Rechazo)) throw new Interrumpido(`Interrumpido: ${nombre} dejó de responder a mitad del trabajo. Relánzalo cuando quieras.`);
      if (!(e instanceof Rechazo) && !(e instanceof SinRespuesta)) throw e;
      throw volver(motivoDe(e));
    }
  } finally {
    // También si se canceló: la otra PC deja de trabajar y borra su copia.
    await pedir(pc.direccion, `/pcs/v1/trabajos/${t.id}`, { metodo: "DELETE", firma, ms: 5000 }).catch(() => undefined);
  }

  async function seguir(x: Preparado): Promise<Salida> {
    let desde = 0;
    let visto = Date.now();
    for (;;) {
      await dormir(PREGUNTAR_MS, h.signal);
      h.signal.throwIfAborted();
      let a: AvanceEncargo;
      try {
        a = AvanceEncargo.parse(await llamar(`/pcs/v1/trabajos/${t.id}?desde=${desde}`));
      } catch (e) {
        h.signal.throwIfAborted();
        // 404: esa PC se reinició y ya no lo tiene.
        if (e instanceof Rechazo || Date.now() - visto > SIN_RED_MS) throw new Interrumpido(`Interrumpido: ${nombre} dejó de responder a mitad del trabajo. Relánzalo cuando quieras.`);
        continue;
      }
      visto = Date.now();
      desde = a.hasta;
      for (const l of a.lineas) h.log(l);
      // Quedan líneas por leer: se piden antes de mirar si terminó.
      if (a.lineas.length >= 500) continue;
      if (a.estado === "hecho") return { resultado: { ...(await recoger(t, h, x, llamar)), pc: { id, nombre } } };
      if (a.estado === "fallido") {
        await guardarPayload(t.id, { ...t.payload, [SOLO_AQUI]: true });
        throw volver(a.error ?? "no pudo hacerlo");
      }
      if (a.etapa) await h.etapa(`${nombre}: ${a.etapa}`, 0.05 + 0.9 * a.progreso);
    }
  }
}
