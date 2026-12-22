/**
 * El piloto: lo que convierte el plan de las campañas en videos hechos y publicaciones, con la persona
 * diciendo que sí en dos momentos y nada más.
 *
 * 1. «Hazla toda» (`hazlaToda`): con un sí, genera uno tras otro los videos que le faltan a la campaña, por la
 *    cola de la GPU (un trabajo a la vez). Los que salen antes en el calendario van primero en la fila.
 * 2. «Aprueba la semana» (`semanaDelPiloto` y `aprobarFechas`): una sola pantalla con lo que toca publicar.
 *    Lo aprobado queda guardado en la fecha del calendario (`EntradaCalendario.aprobada`).
 * 3. El worker publica lo aprobado cuando llega su hora (`publicarLoQueToca`, cada minuto). Sólo YouTube deja
 *    programar desde afuera; así las cuatro redes funcionan igual.
 *
 * Nunca reintenta solo un trabajo de GPU interrumpido ni publica algo sin aprobar. Sólo servidor.
 */
import { ubicacion } from "../anuncios/catalogo";
import { DatosCampana, type EntradaCalendario } from "../anuncios/esquema";
import { db } from "../db";
import { obtenerRed } from "../redes/index";
import { privacidadEfectiva } from "../redes/opciones";
import { opcionesDeCuentas } from "../redes/opciones-cuenta";
import { leerNegocios } from "../perfil-disco";
import { leerMarketing } from "./disco";
import { conUtm } from "./utm";

export const ESTADOS_FECHA = ["sin-video", "otra-seccion", "haciendose", "revisar", "listo", "aprobada", "publicada", "fallo", "pasada"] as const;
export type EstadoFecha = (typeof ESTADOS_FECHA)[number];

/** Una fecha del plan vista por el piloto. */
export interface FechaPiloto {
  campanaId: string;
  campana: string;
  negocioId: string | null;
  entradaId: string;
  conceptoId: string;
  idea: string;
  seccion: string;
  red: string;
  ubicacion: string;
  dia: string;
  hora: string;
  estado: EstadoFecha;
  proyectoId: string | null;
  renderId: string | null;
  /** Cuentas conectadas de esa red: las del negocio primero. */
  cuentas: { id: string; nombre: string; delNegocio: boolean }[];
  cuentaId: string | null;
  titulo: string;
  descripcion: string;
  error: string;
}

/** Para ordenar la fila de la GPU: cuanto más cerca la fecha, más prioridad (1 a 100). */
export function prioridadPorFecha(dia: string | null, hoy: Date): number {
  if (!dia) return 1;
  const dias = Math.floor((Date.parse(`${dia}T12:00:00`) - hoy.getTime()) / 86_400_000);
  return Math.max(1, Math.min(100, 100 - Math.max(0, dias) * 3));
}

const momento = (e: Pick<EntradaCalendario, "fecha" | "hora">) => new Date(`${e.fecha}T${e.hora}:00`);

/** Título y texto de la publicación: lo que el plan trae en la nota o, si no, el gancho y el llamado. */
export function textoDePublicacion(
  d: DatosCampana,
  e: EntradaCalendario,
  campanaId: string,
  red: string,
): { titulo: string; descripcion: string } {
  const c = d.conceptos.find((x) => x.id === e.conceptoId);
  const titulo = (c?.gancho.trim() || c?.nombre || "Video").slice(0, 100);
  const enlace = d.brief.destino ? conUtm(d.brief.destino, { red, campanaId, conceptoId: e.conceptoId }) : "";
  const base = e.nota.trim() || [c?.promesa, c?.cta].map((x) => x?.trim()).filter(Boolean).join("\n\n");
  // Si el texto ya trae el enlace sin marcas, se cambia por el marcado; si no lo trae, va al final.
  let descripcion = base;
  if (enlace) descripcion = d.brief.destino && base.includes(d.brief.destino) ? base.replace(d.brief.destino, enlace) : [base, enlace].filter(Boolean).join("\n\n");
  return { titulo, descripcion: descripcion.slice(0, 5000) };
}

interface Cuenta {
  id: string;
  red: string;
  usuario: string;
  alias: string | null;
  estado: string;
}

function estadoDeFecha(
  op: Parameters<typeof armarSemana>[0],
  e: EntradaCalendario,
  concepto: DatosCampana["conceptos"][number] | undefined,
  proyectoId: string | null,
  renderId: string | null,
): EstadoFecha {
  const pub = e.publicacionId ? op.publicaciones.get(e.publicacionId) : undefined;
  if (pub) {
    if (pub.estado === "fallida") return "fallo";
    return pub.estado === "publicada" || pub.estado === "procesando" ? "publicada" : "aprobada";
  }
  if (e.error) return "fallo";
  if (e.aprobada) return "aprobada";
  if (e.hecho) return "publicada";
  if (momento(e).getTime() < op.ahora.getTime()) return "pasada";
  if (!proyectoId) return concepto && concepto.seccion !== "nuevo-video" ? "otra-seccion" : "sin-video";
  if (renderId) return "listo";
  return op.ocupados.has(proyectoId) ? "haciendose" : "revisar";
}

/** Lo que el piloto ve entre dos días (AAAA-MM-DD). Puro sobre lo que ya se leyó de la base. */
export function armarSemana(op: {
  campanas: { id: string; nombre: string; estado: string; datos: unknown }[];
  /** Render aprobado de la versión actual de cada proyecto. */
  renders: Map<string, string>;
  /** Proyectos con trabajos en la fila o corriendo. */
  ocupados: Set<string>;
  /** Proyectos que existen (un video borrado cuenta como «sin video»). */
  proyectos: Set<string>;
  publicaciones: Map<string, { estado: string }>;
  cuentas: Cuenta[];
  cuentasDeNegocio: Map<string, string[]>;
  desde: string;
  hasta: string;
  ahora: Date;
}): FechaPiloto[] {
  const out: FechaPiloto[] = [];
  for (const f of op.campanas) {
    if (f.estado === "archivada") continue;
    const r = DatosCampana.safeParse(f.datos);
    if (!r.success) continue;
    const d = r.data;
    const delNegocio = new Set(d.brief.negocioId ? (op.cuentasDeNegocio.get(d.brief.negocioId) ?? []) : []);
    for (const e of d.calendario) {
      if (e.fecha < op.desde || e.fecha > op.hasta) continue;
      const red = ubicacion(e.ubicacion)?.red;
      if (!red) continue;
      const c = d.conceptos.find((x) => x.id === e.conceptoId);
      const proyectoId = c?.proyectoId && op.proyectos.has(c.proyectoId) ? c.proyectoId : null;
      const renderId = proyectoId ? (op.renders.get(proyectoId) ?? null) : null;
      const cuentas = op.cuentas
        .filter((x) => x.red === red && x.estado === "conectada")
        .map((x) => ({ id: x.id, nombre: x.alias?.trim() || x.usuario, delNegocio: delNegocio.has(x.id) }))
        .sort((a, b) => Number(b.delNegocio) - Number(a.delNegocio));
      const estado = estadoDeFecha(op, e, c, proyectoId, renderId);
      const texto = e.aprobada ? { titulo: e.aprobada.titulo, descripcion: e.aprobada.descripcion } : textoDePublicacion(d, e, f.id, red);
      out.push({
        campanaId: f.id,
        campana: f.nombre,
        negocioId: d.brief.negocioId,
        entradaId: e.id,
        conceptoId: e.conceptoId,
        idea: c?.nombre ?? "",
        seccion: c?.seccion ?? "nuevo-video",
        red,
        ubicacion: e.ubicacion,
        dia: e.fecha,
        hora: e.hora,
        estado,
        proyectoId,
        renderId,
        cuentas,
        cuentaId: e.aprobada?.cuentaId ?? cuentas[0]?.id ?? null,
        titulo: texto.titulo,
        descripcion: texto.descripcion,
        error: e.error,
      });
    }
  }
  return out.sort((a, b) => `${a.dia} ${a.hora}`.localeCompare(`${b.dia} ${b.hora}`));
}

async function leerTodo() {
  const campanas = await db.campana.findMany({ select: { id: true, nombre: true, estado: true, datos: true } });
  const ids = new Set<string>();
  const pubs = new Set<string>();
  for (const f of campanas) {
    const r = DatosCampana.safeParse(f.datos);
    if (!r.success) continue;
    for (const c of r.data.conceptos) if (c.proyectoId) ids.add(c.proyectoId);
    for (const e of r.data.calendario) if (e.publicacionId) pubs.add(e.publicacionId);
  }
  const [proyectos, publicaciones, cuentas] = await Promise.all([
    db.proyecto.findMany({
      where: { id: { in: [...ids] } },
      select: { id: true, versionActual: true, renders: { where: { estado: "aprobado" }, orderBy: { creado: "desc" }, take: 3, select: { id: true, versionNumero: true } }, trabajos: { where: { estado: { in: ["pendiente", "corriendo"] } }, select: { id: true } } },
    }),
    db.publicacion.findMany({ where: { id: { in: [...pubs] } }, select: { id: true, estado: true } }),
    db.cuenta.findMany({ select: { id: true, red: true, usuario: true, alias: true, estado: true } }),
  ]);
  const renders = new Map<string, string>();
  for (const p of proyectos) {
    const r = p.renders.find((x) => x.versionNumero === p.versionActual);
    if (r) renders.set(p.id, r.id);
  }
  const cuentasDeNegocio = new Map(leerNegocios().negocios.map((n) => [n.id, leerMarketing(n.id).cuentas]));
  return {
    campanas,
    renders,
    ocupados: new Set(proyectos.filter((p) => p.trabajos.length).map((p) => p.id)),
    proyectos: new Set(proyectos.map((p) => p.id)),
    publicaciones: new Map(publicaciones.map((p) => [p.id, { estado: p.estado }])),
    cuentas,
    cuentasDeNegocio,
  };
}

export async function semanaDelPiloto(desde: string, hasta: string, ahora = new Date()): Promise<FechaPiloto[]> {
  return armarSemana({ ...(await leerTodo()), desde, hasta, ahora });
}

/** «Hazla toda»: genera los videos que faltan. Devuelve cuántos entraron a la fila y qué no se pudo. */
export async function hazlaToda(campanaId: string, ahora = new Date()) {
  const [{ generarVideo, leerCampana }, { asegurarEstiloDeSlug, slugDeNegocio }] = await Promise.all([import("../anuncios/servicio"), import("../estilo-negocio")]);
  const { datos } = await leerCampana(campanaId);
  // El estilo del negocio, si la campaña no eligió otro.
  if (!datos.brief.plantilla && datos.brief.negocioId && leerNegocios().negocios.some((n) => n.id === datos.brief.negocioId)) {
    const slug = await slugDeNegocio(datos.brief.negocioId);
    await asegurarEstiloDeSlug(slug);
    if (await db.plantilla.findUnique({ where: { slug } })) {
      datos.brief.plantilla = slug;
      await db.campana.update({ where: { id: campanaId }, data: { datos: DatosCampana.parse(datos) as object } });
    }
  }
  const primera = new Map<string, string>();
  for (const e of [...datos.calendario].sort((a, b) => a.fecha.localeCompare(b.fecha))) if (!primera.has(e.conceptoId)) primera.set(e.conceptoId, e.fecha);
  const pendientes = datos.conceptos.filter((c) => c.seccion === "nuevo-video" && !c.proyectoId);
  // Los que salen antes van primero a la fila.
  pendientes.sort((a, b) => (primera.get(a.id) ?? "9999").localeCompare(primera.get(b.id) ?? "9999"));
  const generados: string[] = [];
  const noSe: { idea: string; motivo: string }[] = [];
  for (const c of pendientes) {
    try {
      const p = await generarVideo(campanaId, c.id);
      await db.trabajo.updateMany({ where: { proyectoId: p.id, estado: "pendiente" }, data: { prioridad: prioridadPorFecha(primera.get(c.id) ?? null, ahora) } });
      generados.push(c.nombre);
    } catch (e) {
      noSe.push({ idea: c.nombre, motivo: e instanceof Error ? e.message : String(e) });
    }
  }
  const otras = datos.conceptos.filter((c) => c.seccion !== "nuevo-video" && !c.proyectoId).map((c) => ({ idea: c.nombre, seccion: c.seccion }));
  return { generados, noSe, otras };
}

export interface Aprobacion {
  campanaId: string;
  entradaId: string;
  /** null = quitar la aprobación. */
  cuentaId: string | null;
  titulo?: string;
  descripcion?: string;
}

/** Aprueba (o desaprueba) fechas del plan. Comprueba render, cuenta y red antes de guardar. */
export async function aprobarFechas(lista: Aprobacion[], ahora = new Date()): Promise<{ aprobadas: number }> {
  const porCampana = new Map<string, Aprobacion[]>();
  for (const a of lista) porCampana.set(a.campanaId, [...(porCampana.get(a.campanaId) ?? []), a]);
  let aprobadas = 0;
  for (const [campanaId, items] of porCampana) {
    const fila = await db.campana.findUniqueOrThrow({ where: { id: campanaId } });
    const d = DatosCampana.parse(fila.datos);
    for (const a of items) {
      const e = d.calendario.find((x) => x.id === a.entradaId);
      if (!e) throw new Error("Esa fecha ya no está en el calendario de la campaña.");
      if (e.publicacionId) throw new Error("Esa fecha ya se publicó.");
      if (a.cuentaId === null) {
        e.aprobada = null;
        continue;
      }
      const c = d.conceptos.find((x) => x.id === e.conceptoId);
      if (!c?.proyectoId) throw new Error(`«${c?.nombre ?? "La idea"}» todavía no tiene video.`);
      const p = await db.proyecto.findUnique({ where: { id: c.proyectoId }, select: { versionActual: true } });
      const render = p ? await db.render.findFirst({ where: { proyectoId: c.proyectoId, versionNumero: p.versionActual, estado: "aprobado" }, orderBy: { creado: "desc" } }) : null;
      if (!render) throw new Error(`El video de «${c.nombre}» todavía no pasó la revisión.`);
      const cuenta = await db.cuenta.findUnique({ where: { id: a.cuentaId } });
      const red = ubicacion(e.ubicacion)?.red;
      if (!cuenta || cuenta.red !== red) throw new Error(`Elige una cuenta de ${red ?? "esa red"} para «${c.nombre}».`);
      if (momento(e).getTime() <= ahora.getTime()) throw new Error(`La hora de «${c.nombre}» ya pasó: cámbiala en el calendario de la campaña.`);
      const texto = textoDePublicacion(d, e, campanaId, cuenta.red);
      e.aprobada = {
        cuentaId: cuenta.id,
        renderId: render.id,
        titulo: (a.titulo?.trim() || texto.titulo).slice(0, 100),
        descripcion: (a.descripcion ?? texto.descripcion).slice(0, 5000),
        en: ahora.toISOString(),
      };
      e.error = "";
      aprobadas++;
    }
    await db.campana.update({ where: { id: campanaId }, data: { datos: DatosCampana.parse(d) as object } });
  }
  const { avisarCambioDeCampanas } = await import("../consola-dimerso/enviar");
  avisarCambioDeCampanas();
  return { aprobadas };
}

/** Pasadas más de este tiempo, una fecha aprobada ya no se publica sola: se avisa. */
const TOLERANCIA_MS = 6 * 3_600_000;

/** Para el worker: publica lo aprobado cuya hora llegó. Devuelve cuántas encoló. */
export async function publicarLoQueToca(ahora = new Date()): Promise<number> {
  const { publicarRender } = await import("../publicar-render");
  const filas = await db.campana.findMany({ where: { estado: { not: "archivada" } }, select: { id: true, datos: true } });
  const apagados = new Set(leerNegocios().negocios.filter((n) => !leerMarketing(n.id).piloto.activo).map((n) => n.id));
  let encoladas = 0;
  for (const f of filas) {
    const r = DatosCampana.safeParse(f.datos);
    if (!r.success) continue;
    const d = r.data;
    if (d.brief.negocioId && apagados.has(d.brief.negocioId)) continue;
    let cambio = false;
    for (const e of d.calendario) {
      if (!e.aprobada || e.publicacionId || e.error) continue;
      const t = momento(e).getTime();
      if (t > ahora.getTime()) continue;
      cambio = true;
      if (ahora.getTime() - t > TOLERANCIA_MS) {
        e.error = "Se pasó la hora sin que Geeper estuviera abierto. Apruébala con otra fecha.";
        continue;
      }
      const c = d.conceptos.find((x) => x.id === e.conceptoId);
      const a = e.aprobada;
      // Si ya existe (la campaña se guardó encima desde otra pestaña), se usa esa: nunca dos veces.
      const previa = await db.publicacion.findUnique({ where: { renderId_cuentaId: { renderId: a.renderId, cuentaId: a.cuentaId } } });
      if (previa) {
        e.publicacionId = previa.id;
        e.hecho = true;
        continue;
      }
      try {
        if (!c?.proyectoId) throw new Error("La idea ya no tiene video.");
        const cuenta = await db.cuenta.findUniqueOrThrow({ where: { id: a.cuentaId } });
        const red = obtenerRed(cuenta.red);
        // Lo que la persona eligió para esa cuenta en Cuentas; si no eligió, público donde se pueda.
        const elegida = (await opcionesDeCuentas([cuenta.id])).get(cuenta.id)!.privacidad;
        const privacidad = privacidadEfectiva({ privacidad: elegida ?? "publico" }, red.privacidades);
        const [pub] = await publicarRender(c.proyectoId, {
          renderId: a.renderId,
          destinos: [{ cuentaId: a.cuentaId, titulo: a.titulo || c.nombre, descripcion: a.descripcion, privacidad }],
          productoDimerso: d.brief.productoDimerso,
        });
        e.publicacionId = pub!.id;
        e.hecho = true;
        encoladas++;
      } catch (err) {
        e.error = (err instanceof Error ? err.message : String(err)).slice(0, 300);
      }
    }
    if (cambio) {
      // Se vuelve a leer justo antes de guardar: sólo se tocan las fechas que cambió el piloto.
      const actual = DatosCampana.safeParse((await db.campana.findUnique({ where: { id: f.id }, select: { datos: true } }))?.datos);
      if (!actual.success) continue;
      const porId = new Map(d.calendario.map((e) => [e.id, e]));
      actual.data.calendario = actual.data.calendario.map((e) => {
        const nuevo = porId.get(e.id);
        return nuevo && e.aprobada ? { ...e, publicacionId: nuevo.publicacionId, hecho: nuevo.hecho || e.hecho, error: nuevo.error } : e;
      });
      await db.campana.update({ where: { id: f.id }, data: { datos: DatosCampana.parse(actual.data) as object } });
    }
  }
  return encoladas;
}
