/**
 * Resumen de las campañas de anuncios para la consola Dimerso (contrato campaigns/v1, campanas.ts).
 *
 * Sólo viajan nombres, conteos y resultados: estado, producto, marca, objetivo, ubicaciones, en qué
 * paso va, cuántas ideas y videos, la revisión, la prueba y el gasto. Del brief no sale nada más (ni
 * audiencia, ni oferta, ni afirmaciones, ni guiones): por eso el resumen se arma campo por campo y
 * nunca copiando objetos de la campaña.
 *
 * También van las publicaciones en redes (calendario de cada producto): título, red, cuenta visible,
 * estado, fechas y enlace https. Nunca la descripción, los tokens, el id externo ni los errores.
 * Y las fechas del plan de cada campaña que todavía no se subieron, como `borrador` (planDelCalendario).
 */
import { createHash } from "node:crypto";
import { OBJETIVOS, ubicacion } from "../anuncios/catalogo";
import { DatosCampana, EstadoCampana, datosVacios } from "../anuncios/esquema";
import { leerPrueba } from "../anuncios/lectura";
import { tamanoMuestra } from "../anuncios/muestra";
import type { Revision } from "../anuncios/revision";
import { siguientePaso } from "../anuncios/siguiente";
import {
  DIAS_PASADOS_CALENDARIO,
  ESTADOS_PUBLICACION,
  MAXIMO_BYTES_RESUMEN,
  MAXIMO_PUBLICACIONES,
  REDES,
  VERSION_CAMPANAS,
  resumenCampanas,
  type CampanaResumida,
  type PublicacionResumida,
  type ResumenCampanas,
} from "./campanas";
import { ProductoDimerso } from "../anuncios/esquema";
import type { Vinculo } from "./producto";
import { estadisticasDe, type FilaCifras } from "../estadisticas/cifras";

/** Lo que el resumen necesita de cada fila de Campana. */
export interface FilaCampana {
  id: string;
  nombre: string;
  estado: string;
  datos: unknown;
  actualizado: Date;
}

const MAX_CAMPANAS = 500;
const MAX_VARIANTES = 10;
const MAX_CONTEO = 1_000_000_000;

const corto = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
const conteo = (n: number | null | undefined) => (n == null || !Number.isFinite(n) ? null : Math.min(MAX_CONTEO, Math.max(0, Math.floor(n))));

/**
 * Gasto en centésimas de la moneda (12,34 → 1234). Se multiplica por 100 en todas las monedas, también
 * en las que no usan centavos (JPY, CLP): la consola muestra los montos dividiendo por 100 y formatea
 * con la moneda, así que ¥1 500 viaja como 150000 y se ve como ¥1 500. En las de tres decimales (KWD,
 * BHD) se pierde la milésima, que en un gasto de anuncios no cambia nada.
 */
export function gastoEnCentesimas(gasto: number | null, moneda: string): CampanaResumida["gasto"] {
  if (gasto == null || !Number.isFinite(gasto) || gasto < 0) return null;
  return { monto: Math.min(MAX_CONTEO, Math.round(gasto * 100)), moneda };
}

type Prueba = CampanaResumida["prueba"];

function resumirPrueba(d: DatosCampana): Prueba {
  const p = d.prueba;
  const nombres = Object.fromEntries(d.conceptos.map((c) => [c.id, c.nombre]));
  const ids = [p.control, ...p.tratamientos].filter((x): x is string => Boolean(x));
  const variantes = ids.slice(0, MAX_VARIANTES).map((id, i) => {
    const r = p.resultados[id];
    return { nombre: corto(nombres[id] || "Idea borrada", 80), control: i === 0 && id === p.control, unidades: conteo(r?.unidades), conversiones: conteo(r?.conversiones) };
  });
  const base = { metrica: p.metrica, variantes, inicio: p.inicio, fin: p.fin };
  if (!p.control || !p.tratamientos.length) return { ...base, estado: "sin-prueba", veredicto: "" };
  const conDatos = ids.filter((id) => p.resultados[id]?.unidades != null || p.resultados[id]?.conversiones != null);
  if (!conDatos.length) return { ...base, estado: "sin-datos", veredicto: "" };

  // La misma muestra y la misma lectura que ve la persona en «Comparar».
  const m = tamanoMuestra({ tasaBase: p.tasaBase, efectoMinimo: p.efectoMinimo, alfa: p.alfa, potencia: p.potencia, tratamientos: p.tratamientos.length || 1, volumenDiario: p.volumenDiario });
  const planeada = m.ok ? m.porVariante : null;
  const l = leerPrueba({ control: p.control, tratamientos: p.tratamientos, resultados: p.resultados, alfa: p.alfa, planeada, guardarrailes: p.guardarrailesOk, nombres });
  const completos = ids.every((id) => {
    const r = p.resultados[id];
    return r?.unidades != null && r.unidades > 0 && r.conversiones != null && (planeada == null || r.unidades >= planeada);
  });
  return { ...base, estado: completos && l.ok ? "terminada" : "corriendo", veredicto: corto(l.decision, 300) };
}

/** Una campaña resumida. Función pura: la revisión se calcula afuera (lee los proyectos del disco). */
export function resumirCampana(fila: FilaCampana, revision: Revision): CampanaResumida {
  const leidos = DatosCampana.safeParse(fila.datos);
  const d = leidos.success ? leidos.data : datosVacios();
  const b = d.brief;
  const paso = siguientePaso(d, revision, fila.estado);
  return {
    id: fila.id,
    nombre: corto(fila.nombre.trim() || "Sin nombre", 120),
    estado: EstadoCampana.catch("borrador").parse(fila.estado),
    producto: b.productoDimerso,
    marca: b.marca,
    objetivo: OBJETIVOS[b.objetivo],
    ubicaciones: b.ubicaciones.slice(0, 20).map((id) => corto(ubicacion(id)?.nombre ?? id, 40)),
    etapa: Math.min(6, Math.max(1, paso.etapa)),
    siguientePaso: corto(paso.titulo, 200),
    ideas: d.conceptos.length,
    videos: d.conceptos.filter((c) => c.proyectoId).length,
    revision: { fallan: revision.resumen.fail, faltaSaber: revision.resumen.unknown, pasan: revision.resumen.pass },
    prueba: resumirPrueba(d),
    gasto: gastoEnCentesimas(d.prueba.gasto, d.prueba.moneda),
    actualizado: fila.actualizado.toISOString(),
  };
}

/** Lo que el resumen necesita de cada Publicacion (con su cuenta). */
export interface FilaPublicacion {
  id: string;
  proyectoId: string;
  titulo: string;
  estado: string;
  programada: Date | null;
  urlExterna: string | null;
  productoDimerso: string | null;
  creado: Date;
  actualizado: Date;
  /** Cuándo la cerró el worker como publicada; las filas de antes no la tienen y se usa `actualizado`. */
  publicadaEn?: Date | null;
  cuenta: { red: string; usuario: string; alias: string | null };
}

/** Lo que además lee el resumen si la fila trae las cifras (columnas de Publicacion). */
type ConCifras = Partial<FilaCifras>;

const esRed = (r: string): r is PublicacionResumida["red"] => (REDES as readonly string[]).includes(r);
const esEstado = (e: string): e is PublicacionResumida["estado"] => (ESTADOS_PUBLICACION as readonly string[]).includes(e);

function urlHttps(u: string | null): string | null {
  if (!u || u.length > 500) return null;
  try {
    return new URL(u).protocol === "https:" ? u : null;
  } catch {
    return null;
  }
}

/**
 * `publicada`: la hora en que el worker la cerró (`publicadaEn`; en filas viejas, `actualizado`). Si
 * estaba programada para más tarde (YouTube sube el video privado y la red lo publica a esa hora): antes
 * de esa hora va null y el calendario usa `programada`; después, la fecha es `programada`.
 */
export function fechaPublicada(p: Pick<FilaPublicacion, "estado" | "programada" | "actualizado" | "publicadaEn">, ahora = new Date()): Date | null {
  if (p.estado !== "publicada") return null;
  const cerrada = p.publicadaEn ?? p.actualizado;
  if (p.programada && p.programada.getTime() > cerrada.getTime()) return p.programada.getTime() <= ahora.getTime() ? p.programada : null;
  return cerrada;
}

function cifrasDe(p: ConCifras) {
  return estadisticasDe({
    vistas: p.vistas ?? null, meGusta: p.meGusta ?? null, comentarios: p.comentarios ?? null, compartidos: p.compartidos ?? null,
    estadisticasFuente: p.estadisticasFuente ?? null, estadisticasMedidas: p.estadisticasMedidas ?? null,
  });
}

/** Una publicación resumida, o null si su red o su estado no están en el contrato. */
export function resumirPublicacion(p: FilaPublicacion & ConCifras, vinculos: Map<string, Vinculo>, ahora = new Date()): PublicacionResumida | null {
  if (!esRed(p.cuenta.red) || !esEstado(p.estado)) return null;
  const v = vinculos.get(p.proyectoId);
  const propio = ProductoDimerso.safeParse(p.productoDimerso);
  const publicada = fechaPublicada(p, ahora);
  return {
    id: p.id,
    producto: propio.success ? propio.data : (v?.producto ?? null),
    campana: v?.campana ?? null,
    titulo: corto(p.titulo, 150),
    red: p.cuenta.red,
    cuenta: corto(p.cuenta.alias?.trim() || p.cuenta.usuario, 80),
    estado: p.estado,
    creada: p.creado.toISOString(),
    programada: p.programada?.toISOString() ?? null,
    publicada: publicada?.toISOString() ?? null,
    url: urlHttps(p.urlExterna),
    // Sólo de lo que ya salió: un borrador o una pendiente no tiene cifras que mostrar.
    estadisticas: p.estado === "publicada" ? cifrasDe(p) : null,
  };
}

/** La fecha con la que la publicación cae en el calendario (regla del contrato). */
export function fechaDeCalendario(p: PublicacionResumida): string {
  return p.publicada ?? p.programada ?? p.creada;
}

/**
 * Las de los últimos 90 días y todas las futuras. Si son más de 2000, quedan las más cercanas a hoy.
 * Devueltas de la más cercana a la más lejana (así se recorta por el final si el cuerpo es grande).
 */
export function publicacionesDelCalendario(filas: (FilaPublicacion & ConCifras)[], vinculos: Map<string, Vinculo>, ahora = new Date()): PublicacionResumida[] {
  const desde = ahora.getTime() - DIAS_PASADOS_CALENDARIO * 86_400_000;
  const distancia = (p: PublicacionResumida) => Math.abs(Date.parse(fechaDeCalendario(p)) - ahora.getTime());
  return filas
    .map((f) => resumirPublicacion(f, vinculos, ahora))
    .filter((p): p is PublicacionResumida => p !== null && Date.parse(fechaDeCalendario(p)) >= desde)
    .sort((a, b) => distancia(a) - distancia(b))
    .slice(0, MAXIMO_PUBLICACIONES);
}

/** Prefijo del id de una fecha del plan en el resumen; las publicaciones reales usan su cuid. */
export const PREFIJO_PLAN = "plan-";

const diaLocal = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * Las fechas del plan de cada campaña (pestaña «Calendario», `datos.calendario`) como publicaciones en
 * estado `borrador` con la hora planeada en `programada`: así la consola ve en su calendario lo que viene,
 * no sólo lo que ya se subió. Viaja sólo el nombre de la idea, la red y la fecha; nunca la nota.
 *
 * Quedan fuera las campañas archivadas, las fechas marcadas como hechas, las ubicaciones de redes que
 * el contrato no conoce (LinkedIn) y las fechas que ya tienen una publicación real de la misma campaña,
 * en la misma red y el mismo día. Mismas ventanas que las reales: 90 días atrás y todo lo futuro.
 * Devueltas de la más cercana a hoy a la más lejana.
 */
export function planDelCalendario(filas: FilaCampana[], reales: PublicacionResumida[], ahora = new Date()): PublicacionResumida[] {
  const desde = ahora.getTime() - DIAS_PASADOS_CALENDARIO * 86_400_000;
  const ocupadas = new Set<string>();
  for (const p of reales) {
    const cuando = p.programada ?? p.publicada;
    if (p.campana && cuando) ocupadas.add(`${p.campana}|${p.red}|${diaLocal(new Date(cuando))}`);
  }
  const salida: PublicacionResumida[] = [];
  for (const f of filas) {
    if (f.estado === "archivada") continue;
    const leidos = DatosCampana.safeParse(f.datos);
    if (!leidos.success) continue;
    const d = leidos.data;
    const nombres = new Map(d.conceptos.map((c) => [c.id, c.nombre]));
    for (const e of d.calendario) {
      const red = ubicacion(e.ubicacion)?.red;
      if (e.hecho || !red || !esRed(red)) continue;
      const cuando = new Date(`${e.fecha}T${e.hora}:00`);
      if (!Number.isFinite(cuando.getTime()) || cuando.getTime() < desde) continue;
      if (ocupadas.has(`${f.id}|${red}|${e.fecha}`)) continue;
      salida.push({
        // Dos campañas hechas con la misma plantilla repiten ids de entrada: el id mezcla los dos.
        id: `${PREFIJO_PLAN}${createHash("sha256").update(`${f.id}|${e.id}`).digest("base64url").slice(0, 24)}`,
        producto: d.brief.productoDimerso,
        campana: f.id,
        titulo: corto(nombres.get(e.conceptoId)?.trim() || "Idea de la campaña", 150),
        red,
        cuenta: "",
        estado: "borrador",
        creada: f.actualizado.toISOString(),
        programada: cuando.toISOString(),
        publicada: null,
        url: null,
        estadisticas: null,
      });
    }
  }
  const distancia = (p: PublicacionResumida) => Math.abs(Date.parse(p.programada!) - ahora.getTime());
  return salida.sort((a, b) => distancia(a) - distancia(b));
}

const bytes = (x: unknown) => Buffer.byteLength(JSON.stringify(x));

/** Cuántos elementos de la lista caben en `libres` bytes (cada uno más su coma). */
function cuantosCaben(lista: unknown[], libres: number): number {
  let usado = 0;
  for (let i = 0; i < lista.length; i++) {
    usado += bytes(lista[i]) + 1;
    if (usado > libres) return i;
  }
  return lista.length;
}

/**
 * El resumen completo, validado con el esquema del contrato. Si no cabe en el máximo, primero se dejan
 * fuera las publicaciones más lejanas a hoy y después las campañas actualizadas hace más tiempo.
 * `publicaciones` llega ordenada de la más cercana a la más lejana; sale ordenada por fecha.
 */
export function armarResumen(campanas: CampanaResumida[], publicaciones: PublicacionResumida[] = [], ahora = new Date()): ResumenCampanas {
  let cs = [...campanas].sort((a, b) => b.actualizado.localeCompare(a.actualizado)).slice(0, MAX_CAMPANAS);
  let ps = publicaciones.slice(0, MAXIMO_PUBLICACIONES);
  const base = bytes({ version: VERSION_CAMPANAS, origen: "geeper", generado: ahora.toISOString(), campanas: [], publicaciones: [] });
  const libres = MAXIMO_BYTES_RESUMEN - base;
  cs = cs.slice(0, cuantosCaben(cs, libres));
  const usadoCampanas = cs.reduce((n, c) => n + bytes(c) + 1, 0);
  ps = ps.slice(0, cuantosCaben(ps, libres - usadoCampanas));
  ps.sort((a, b) => fechaDeCalendario(a).localeCompare(fechaDeCalendario(b)));
  return resumenCampanas.parse({ version: VERSION_CAMPANAS, origen: "geeper", generado: ahora.toISOString(), campanas: cs, publicaciones: ps });
}

/** Las columnas de Publicacion que lee el resumen (también «Cómo les fue»). */
export const COLUMNAS_RESUMEN = {
  id: true, proyectoId: true, titulo: true, estado: true, programada: true, urlExterna: true, productoDimerso: true, creado: true, actualizado: true,
  publicadaEn: true, vistas: true, meGusta: true, comentarios: true, compartidos: true, estadisticasFuente: true, estadisticasMedidas: true,
} as const;

/** Lee todas las campañas y las publicaciones del calendario de la base y arma el resumen. */
export async function resumenDesdeLaBase(ahora = new Date()): Promise<ResumenCampanas> {
  const [{ db }, { revisionDe }, { vinculosDeProyectos }] = await Promise.all([import("../db"), import("../anuncios/servicio"), import("./producto")]);
  const filas = await db.campana.findMany({ orderBy: [{ actualizado: "desc" }] });
  const campanas: CampanaResumida[] = [];
  for (const f of filas.slice(0, MAX_CAMPANAS)) {
    const d = DatosCampana.safeParse(f.datos);
    const revision = await revisionDe(d.success ? d.data : datosVacios());
    campanas.push(resumirCampana(f, revision));
  }
  const desde = new Date(ahora.getTime() - DIAS_PASADOS_CALENDARIO * 86_400_000);
  // `actualizado` ≥ `creado` y ≥ la fecha de publicada: con eso y `programada` alcanza para la ventana.
  const pubs = await db.publicacion.findMany({
    where: { OR: [{ actualizado: { gte: desde } }, { programada: { gte: desde } }] },
    select: { ...COLUMNAS_RESUMEN, cuenta: { select: { red: true, usuario: true, alias: true } } },
  });
  const reales = publicacionesDelCalendario(pubs, vinculosDeProyectos(filas), ahora);
  // Las reales primero: si no caben todas, se recortan antes las fechas del plan.
  return armarResumen(campanas, [...reales, ...planDelCalendario(filas, reales, ahora)], ahora);
}
