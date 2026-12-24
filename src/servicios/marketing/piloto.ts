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
import { ubicacion } from "@/lib/anuncios/catalogo";
import { DatosCampana, esTareaInterna, type EntradaCalendario } from "@/lib/anuncios/esquema";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { leerOpciones, type OpcionesPublicar } from "../redes/opciones";
import { conReintentos } from "@/lib/almacen";
import type { InfoProyecto } from "@/lib/anuncios/revision";
import { impedimentoAnuncio, momento, negocioHabilitado, revisarAnuncio, vistaFecha } from "./autorizacion";
import { infoProyectos } from "../anuncios/info-proyectos";
import { opcionesDeCuentas } from "../redes/opciones-cuenta";
import { leerNegocios } from "@/lib/perfil-disco";
import { leerMarketing } from "@/lib/marketing/disco";
import { conUtm } from "@/lib/marketing/utm";

export const ESTADOS_FECHA = ["sin-video", "otra-seccion", "haciendose", "revisar", "listo", "aprobada", "enCola", "procesando", "cancelada", "borrador", "publicada", "fallo", "pasada"] as const;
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
  archivo: string | null;
  version: number | null;
  revocable: boolean;
  cuentas: { id: string; nombre: string; delNegocio: boolean; privacidad: string; pie: string; sello: string }[];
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


/** Título y texto de la publicación: lo que el plan trae en la nota o, si no, el gancho y el llamado. */
export function textoDePublicacion(
  d: DatosCampana,
  e: EntradaCalendario,
  campanaId: string,
  red: string,
): { titulo: string; descripcion: string } {
  const c = d.conceptos.find((x) => x.id === e.conceptoId);
  const titulo = (c?.gancho.trim() || c?.nombre || "Video").slice(0, 100);
  const destino = c?.destinoProducto || d.brief.destino;
  const enlace = destino ? conUtm(destino, { red, campanaId, conceptoId: e.conceptoId }) : "";
  const base = e.nota.trim() || [c?.promesa, c?.cta].map((x) => x?.trim()).filter(Boolean).join("\n\n");
  // Si el texto ya trae el enlace sin marcas, se cambia por el marcado; si no lo trae, va al final.
  let descripcion = base;
  if (enlace) descripcion = destino && base.includes(destino) ? base.replace(destino, enlace) : [base, enlace].filter(Boolean).join("\n\n");
  return { titulo, descripcion: descripcion.slice(0, 5000) };
}

interface Cuenta {
  externoId?: string;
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
    if (pub.estado === "publicada" || pub.estado === "procesando" || pub.estado === "cancelada" || pub.estado === "borrador") return pub.estado;
    return "enCola";
  }
  if (e.error || e.publicacionId) return "fallo";
  if (e.aprobada) return "aprobada";
  if (e.hecho) return "revisar";
  if (momento(e).getTime() < op.ahora.getTime()) return "pasada";
  if (!proyectoId) return concepto && concepto.seccion !== "nuevo-video" ? "otra-seccion" : "sin-video";
  if (renderId) return "listo";
  return op.ocupados.has(proyectoId) ? "haciendose" : "revisar";
}

/** Las cuentas conectadas de esa red en las que puede salir, primero las del negocio. */
function cuentasDeFecha(op: Parameters<typeof armarSemana>[0], campanaId: string, d: DatosCampana, e: EntradaCalendario, red: string, renderId: string | null): FechaPiloto["cuentas"] {
  const delNegocio = new Set(d.brief.negocioId ? (op.cuentasDeNegocio.get(d.brief.negocioId) ?? []) : []);
  return op.cuentas
    .filter((x) => x.red === red && x.estado === "conectada" && (!d.brief.negocioId || delNegocio.has(x.id)))
    .map((x) => ({
      id: x.id, nombre: x.alias?.trim() ? `${x.alias} (${x.usuario})` : x.usuario, delNegocio: delNegocio.has(x.id),
      ...vistaFecha(campanaId, d, e, renderId ?? "", x, op.opciones?.get(x.id) ?? leerOpciones({})),
    }))
    .sort((a, b) => Number(b.delNegocio) - Number(a.delNegocio));
}

/** Lo que impide aprobar una fecha lista o publicar una aprobada, y las cuentas que le quedan. */
function revisarFecha(
  op: Parameters<typeof armarSemana>[0], d: DatosCampana, e: EntradaCalendario,
  estado: EstadoFecha, proyectoId: string | null, renderId: string | null, cuentas: FechaPiloto["cuentas"],
): Pick<FechaPiloto, "estado" | "error" | "cuentas"> {
  if (estado === "aprobada" && op.opciones && !cuentas.some((x) => x.id === e.aprobada?.cuentaId && x.sello === e.aprobada?.sello)) {
    return { estado: "fallo", error: "Cambió la entrega, la cuenta o el permiso. Retira la aprobación y vuelve a revisar.", cuentas };
  }
  if (estado !== "listo") return { estado, error: e.error, cuentas };
  if (proyectoId && op.revision) {
    const negocio = d.brief.negocioId;
    const bloqueo = negocio && !op.habilitados?.has(negocio)
      ? "Revisa el negocio y activa el piloto antes de aprobar."
      : impedimentoAnuncio(d, proyectoId, op.revision, e);
    if (bloqueo) return { estado: "revisar", error: bloqueo, cuentas };
  }
  const libres = cuentas.filter((x) => !op.usados?.has(`${renderId}:${x.id}`));
  if (!libres.length && cuentas.length) {
    return { estado: "revisar", error: "Esta entrega ya tiene fecha en esa cuenta. Crea otra entrega para esta fecha.", cuentas: libres };
  }
  return { estado, error: e.error, cuentas: libres };
}

function fechaDelPiloto(op: Parameters<typeof armarSemana>[0], f: { id: string; nombre: string }, d: DatosCampana, e: EntradaCalendario, red: string): FechaPiloto {
  const c = d.conceptos.find((x) => x.id === e.conceptoId);
  const proyectoId = c?.proyectoId && op.proyectos.has(c.proyectoId) ? c.proyectoId : null;
  const renderId = proyectoId ? (op.renders.get(proyectoId) ?? null) : null;
  const entrega = renderId ? op.archivos?.get(renderId) : null;
  const { estado, error, cuentas } = revisarFecha(op, d, e, estadoDeFecha(op, e, c, proyectoId, renderId), proyectoId, renderId, cuentasDeFecha(op, f.id, d, e, red, renderId));
  const { titulo, descripcion } = e.aprobada ?? textoDePublicacion(d, e, f.id, red);
  return {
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
    archivo: entrega?.ruta ?? null,
    version: entrega?.version ?? null,
    revocable: !!e.aprobada && !e.publicacionId,
    cuentas,
    cuentaId: e.aprobada?.cuentaId ?? cuentas[0]?.id ?? null,
    titulo,
    descripcion,
    error,
  };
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
  opciones?: Map<string, OpcionesPublicar>;
  archivos?: Map<string, { ruta: string; version: number }>;
  usados?: Set<string>;
  revision?: Record<string, InfoProyecto>;
  habilitados?: Set<string>;
  cuentasDeNegocio: Map<string, string[]>;
  desde: string;
  hasta: string;
  ahora: Date;
}): FechaPiloto[] {
  const out: FechaPiloto[] = [];
  for (const f of op.campanas) {
    if (f.estado === "archivada") continue;
    const d = DatosCampana.safeParse(f.datos).data;
    if (!d) continue;
    for (const e of d.calendario) {
      if (esTareaInterna(e) || e.fecha < op.desde || e.fecha > op.hasta) continue;
      const red = ubicacion(e.ubicacion)?.red;
      if (red) out.push(fechaDelPiloto(op, f, d, e, red));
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
      where: { estado: { not: "papelera" }, id: { in: [...ids] } },
      select: { id: true, slug: true, versionActual: true, renders: { where: { estado: "aprobado" }, orderBy: [{ creado: "desc" }, { id: "desc" }], select: { id: true, ruta: true, versionNumero: true } }, trabajos: { where: { estado: { in: ["pendiente", "corriendo"] } }, select: { id: true } } },
    }),
    db.publicacion.findMany({ where: { id: { in: [...pubs] } }, select: { id: true, estado: true } }),
    db.cuenta.findMany({ select: { id: true, red: true, externoId: true, usuario: true, alias: true, estado: true } }),
  ]);
  const renders = new Map<string, string>();
  const archivos = new Map<string, { ruta: string; version: number }>();
  for (const p of proyectos) {
    const r = p.renders.find((x) => x.versionNumero === p.versionActual);
    if (r) {
      renders.set(p.id, r.id);
      archivos.set(r.id, { ruta: `${p.slug}/${r.ruta}`, version: p.versionActual });
    }
  }
  const usados = new Set((await db.publicacion.findMany({ where: { renderId: { in: [...renders.values()] } }, select: { renderId: true, cuentaId: true } }))
    .map((p) => `${p.renderId}:${p.cuentaId}`));
  for (const fila of campanas) {
    if (fila.estado === "archivada") continue;
    for (const e of DatosCampana.safeParse(fila.datos).data?.calendario ?? []) {
      if (e.aprobada && !e.publicacionId) usados.add(`${e.aprobada.renderId}:${e.aprobada.cuentaId}`);
    }
  }
  const habilitados = new Set<string>();
  const cuentasDeNegocio = new Map(leerNegocios().negocios.map((n) => {
    const m = leerMarketing(n.id);
    if (m.piloto.activo) habilitados.add(n.id);
    return [n.id, m.cuentas] as const;
  }));
  const revision = await infoProyectos([...renders.keys()], db, [...renders.values()]);
  return {
    campanas, archivos, usados, revision, habilitados, opciones: await opcionesDeCuentas(cuentas.map((c) => c.id)),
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
  const [{ generarVideo, leerCampana, guardarDatos }, { asegurarEstiloDeSlug, slugDeNegocio }] = await Promise.all([import("../anuncios/servicio"), import("@/lib/estilo-negocio")]);
  const { datos } = await leerCampana(campanaId);
  // El estilo del negocio, si la campaña no eligió otro.
  if (!datos.brief.plantilla && datos.brief.negocioId && leerNegocios().negocios.some((n) => n.id === datos.brief.negocioId)) {
    const slug = await slugDeNegocio(datos.brief.negocioId);
    await asegurarEstiloDeSlug(slug);
    if (await db.plantilla.findUnique({ where: { slug } })) {
      datos.brief.plantilla = slug;
      await guardarDatos(campanaId, { datos });
    }
  }
  const primera = new Map<string, string>();
  for (const e of [...datos.calendario].sort((a, b) => a.fecha.localeCompare(b.fecha))) if (!esTareaInterna(e) && !primera.has(e.conceptoId)) primera.set(e.conceptoId, e.fecha);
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
  renderId?: string | null;
  sello?: string;
  titulo?: string;
  descripcion?: string;
}

/** El video y la cuenta de una fecha que se quiere aprobar, si siguen siendo los que la persona revisó. */
async function entregaPorAprobar(tx: Prisma.TransactionClient, d: DatosCampana, e: EntradaCalendario, a: Aprobacion & { cuentaId: string }, ahora: Date) {
  if (esTareaInterna(e) || e.hecho || e.aprobada) throw new Error("Esa fecha es interna, está hecha o ya fue aprobada.");
  if (!(momento(e).getTime() > ahora.getTime())) throw new Error("Cambia la hora en el calendario y vuelve a revisar.");
  const c = d.conceptos.find((x) => x.id === e.conceptoId);
  if (!c?.proyectoId) throw new Error("La idea ya no tiene video.");
  const p = await tx.proyecto.findUniqueOrThrow({ where: { id: c.proyectoId } });
  const render = await tx.render.findFirst({ where: { proyectoId: p.id, versionNumero: p.versionActual, estado: "aprobado" }, orderBy: [{ creado: "desc" }, { id: "desc" }] });
  if (!render || p.estado === "papelera" || render.id !== a.renderId) throw new Error("Cambió el video. Revisa la entrega actual.");
  const cuenta = await tx.cuenta.findUniqueOrThrow({ where: { id: a.cuentaId } });
  if (cuenta.estado !== "conectada" || cuenta.red !== ubicacion(e.ubicacion)?.red ||
    (p.negocioId && p.negocioId !== d.brief.negocioId) || !negocioHabilitado(d.brief.negocioId, cuenta.id)) {
    throw new Error("Revisa que el negocio tenga el piloto activo y la cuenta conectada.");
  }
  return { idea: c.nombre, proyectoId: p.id, render, cuenta };
}

/** Reserva cada entrega una sola vez por cuenta. Si alguna cambió, no se aprueba el lote a medias. */
export async function aprobarFechas(lista: Aprobacion[], ahora = new Date()) {
  if (!lista.length) return { aprobadas: 0 };
  const aprobadas = await conReintentos(() => db.$transaction(async (tx) => {
    await tx.$executeRaw`UPDATE "Campana" SET "id" = "id" WHERE "id" = ${lista[0]!.campanaId}`;
    const filas = await tx.campana.findMany({ where: { estado: { not: "archivada" } }, select: { id: true, datos: true } });
    const planes = new Map(filas.map((f) => [f.id, DatosCampana.safeParse(f.datos).data]));
    const reservadas = new Set<string>();
    for (const d of planes.values()) for (const e of d?.calendario ?? []) {
      if (e.aprobada && !e.publicacionId) reservadas.add(`${e.aprobada.renderId}:${e.aprobada.cuentaId}`);
    }
    const opciones = await opcionesDeCuentas(lista.flatMap((x) => x.cuentaId ? [x.cuentaId] : []), tx);
    let n = 0;
    for (const a of lista) {
      const d = planes.get(a.campanaId);
      const e = d?.calendario.find((x) => x.id === a.entradaId);
      if (!d || !e || e.publicacionId) throw new Error("La fecha cambió o ya tiene publicación.");
      if (!a.cuentaId) {
        e.aprobada = null;
        e.error = "";
        continue;
      }
      const { idea, proyectoId, render, cuenta } = await entregaPorAprobar(tx, d, e, { ...a, cuentaId: a.cuentaId }, ahora);
      const clave = `${render.id}:${cuenta.id}`;
      if (reservadas.has(clave) || await tx.publicacion.findUnique({ where: { renderId_cuentaId: { renderId: render.id, cuentaId: cuenta.id } } })) {
        throw new Error(`${idea} ya tiene envío o se repite en esa cuenta. Elige una fecha por entrega o produce otra versión.`);
      }
      const { sello, instante, privacidad } = vistaFecha(a.campanaId, d, e, render.id, cuenta, opciones.get(cuenta.id)!);
      if (sello !== a.sello) throw new Error("La fecha o la cuenta cambió. Recarga y revisa la privacidad.");
      await revisarAnuncio(tx, d, proyectoId, render.id, e);
      reservadas.add(clave);
      const texto = textoDePublicacion(d, e, a.campanaId, cuenta.red);
      e.aprobada = {
        sello, instante, privacidad, cuentaId: cuenta.id, renderId: render.id,
        titulo: (a.titulo?.trim() || texto.titulo).slice(0, 100),
        descripcion: (a.descripcion ?? texto.descripcion).slice(0, 5000), en: ahora.toISOString(),
      };
      e.error = "";
      n++;
    }
    for (const id of new Set(lista.map((a) => a.campanaId))) {
      await tx.campana.update({ where: { id }, data: { datos: DatosCampana.parse(planes.get(id)) as object } });
    }
    return n;
  }, { maxWait: 30_000, timeout: 30_000 }));
  const { avisarCambioDeCampanas } = await import("../consola-dimerso/enviar");
  avisarCambioDeCampanas();
  return { aprobadas };
}

const TOLERANCIA_MS = 6 * 3_600_000;

/** Una segunda instancia del worker no puede sustituir una decisión más reciente. */
async function anotarError(id: string, entrada: EntradaCalendario, error: string) {
  await conReintentos(() => db.$transaction(async (tx) => {
    await tx.$executeRaw`UPDATE "Campana" SET "id" = "id" WHERE "id" = ${id}`;
    const d = DatosCampana.safeParse((await tx.campana.findUnique({ where: { id } }))?.datos).data;
    const e = d?.calendario.find((x) => x.id === entrada.id);
    if (!d || !e?.aprobada || e.publicacionId || e.aprobada.sello !== entrada.aprobada?.sello || e.aprobada.en !== entrada.aprobada?.en) return;
    e.error = error.slice(0, 300);
    await tx.campana.update({ where: { id }, data: { datos: d } });
  }, { maxWait: 30_000, timeout: 30_000 }));
}

export async function publicarLoQueToca(ahora = new Date()): Promise<number> {
  const { publicarRender } = await import("../publicar-render");
  const filas = await db.campana.findMany({ where: { estado: { not: "archivada" } }, select: { id: true, datos: true } });
  let encoladas = 0;
  for (const fila of filas) {
    const d = DatosCampana.safeParse(fila.datos).data;
    if (!d) continue;
    for (const e of d.calendario) {
      const a = e.aprobada;
      if (!a || e.publicacionId || e.error || e.hecho || esTareaInterna(e)) continue;
      const t = a.instante ? Date.parse(a.instante) : momento(e).getTime();
      if (t > ahora.getTime() || !negocioHabilitado(d.brief.negocioId, a.cuentaId)) continue;
      try {
        if (!a.sello || !a.privacidad || !Number.isFinite(t)) throw new Error("Vuelve a revisar la cuenta y su privacidad.");
        if (ahora.getTime() - t > TOLERANCIA_MS) throw new Error("Se pasó la hora. Aprueba otra fecha.");
        const c = d.conceptos.find((x) => x.id === e.conceptoId);
        if (!c?.proyectoId) throw new Error("La idea ya no tiene video.");
        await publicarRender(c.proyectoId, {
          renderId: a.renderId, productoDimerso: d.brief.productoDimerso,
          destinos: [{ cuentaId: a.cuentaId, titulo: a.titulo, descripcion: a.descripcion, privacidad: a.privacidad }],
        }, { campanaId: fila.id, entradaId: e.id, aprobada: a });
        encoladas++;
      } catch (err) {
        await anotarError(fila.id, e, err instanceof Error ? err.message : String(err));
      }
    }
  }
  return encoladas;
}
