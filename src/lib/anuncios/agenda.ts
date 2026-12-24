/**
 * El calendario de Anuncios: en un solo lugar, todo lo planeado en la pestaña «Calendario» de cada campaña y
 * las publicaciones reales (programadas, subiendo, publicadas…), para filtrar por producto, red y campaña.
 *
 * Una fecha vinculada sólo se sustituye por su propia publicación. Para datos antiguos sin vínculo
 * se compara proyecto, red y día. Las fechas del plan van como día y hora locales (así se guardan); las reales, como
 * instante ISO, y la pantalla las pasa a la hora de la persona. Sólo lee; sin IA, red ni GPU.
 */
import { ubicacion } from "./catalogo";
import { DatosCampana, type ProductoDimerso } from "./esquema";
import type { IdSeccion } from "../paquetes/secciones";
import { vinculosDeProyectos, type FilaVinculo } from "../consola-dimerso/producto";

import { REDES_AGENDA, type RedAgenda } from "./agenda-vista";

export { REDES_AGENDA, type RedAgenda };

interface Base {
  /** `plan:<campaña>:<entrada>` o `pub:<publicación>`. */
  id: string;
  titulo: string;
  red: RedAgenda;
  producto: ProductoDimerso | null;
  /** El negocio de «Mis negocios» de su campaña (brief.negocioId), si tiene. */
  negocio: string | null;
  campanaId: string | null;
  proyectoId: string | null;
}

export interface FechaDelPlan extends Base {
  tipo: "plan";
  campanaId: string;
  entradaId: string;
  ubicacion: string;
  seccion: IdSeccion | null;
  /** AAAA-MM-DD y HH:MM, como se guardaron. */
  dia: string;
  hora: string;
  hecho: boolean;
}

export interface PublicacionReal extends Base {
  tipo: "publicacion";
  estado: string;
  cuenta: string;
  /** Cuándo salió o, si no, cuándo está programada. null = pendiente sin hora. */
  momento: string | null;
  url: string | null;
}

export type ItemAgenda = FechaDelPlan | PublicacionReal;

export interface CampanaAgenda {
  id: string;
  nombre: string;
  producto: ProductoDimerso | null;
  negocio: string | null;
}

export interface Agenda {
  items: ItemAgenda[];
  /** Las campañas que tienen algo en el calendario (para el filtro), de la más nueva a la más vieja. */
  campanas: CampanaAgenda[];
}

export interface FilaCampanaAgenda extends FilaVinculo {
  nombre: string;
  estado: string;
}

export interface FilaPublicacionAgenda {
  id: string;
  proyectoId: string;
  titulo: string;
  estado: string;
  prevista?: Date | null;
  campanaId?: string | null;
  entradaId?: string | null;
  negocioId?: string | null;
  programada: Date | null;
  publicadaEn: Date | null;
  /** Para las publicadas antes de que existiera `publicadaEn`. */
  actualizado: Date;
  productoDimerso: string | null;
  urlExterna: string | null;
  cuenta: { red: string; usuario: string; alias: string | null };
}

const DIA = /^\d{4}-\d{2}-\d{2}$/;
const esRed = (r: string): r is RedAgenda => (REDES_AGENDA as readonly string[]).includes(r);
const dos = (n: number) => String(n).padStart(2, "0");
/** El día en la hora de esta PC (la misma con la que se guardan las fechas del plan). */
const diaLocal = (d: Date) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
const productoValido = (p: string | null): ProductoDimerso | null => (p === "farol" || p === "booka" || p === "delfin" ? p : null);

function urlHttps(u: string | null): string | null {
  if (!u) return null;
  try {
    return new URL(u).protocol === "https:" ? u : null;
  } catch {
    return null;
  }
}

/** La publicación real como item del calendario, o null si no entra (otra red o fuera del tramo). */
function itemDePublicacion(
  p: FilaPublicacionAgenda,
  desde: string,
  hasta: string,
  reales: Set<string>,
  vinculos: ReturnType<typeof vinculosDeProyectos>,
  negocioDe: Map<string, string | null>,
): PublicacionReal | null {
  if (!esRed(p.cuenta.red)) return null;
  const momento = p.publicadaEn ?? p.programada ?? p.prevista ?? (["publicada", "fallida", "cancelada", "procesando", "subiendo"].includes(p.estado) ? p.actualizado : null);
  if (momento) {
    const dia = diaLocal(momento);
    reales.add(p.campanaId && p.entradaId ? `entrada:${p.campanaId}:${p.entradaId}` : `${p.proyectoId}|${p.cuenta.red}|${dia}`);
    if (dia < desde || dia > hasta) return null;
  } else if (p.estado !== "pendiente" && p.estado !== "borrador") return null;
  const v = vinculos.get(p.proyectoId);
  return {
    tipo: "publicacion",
    id: `pub:${p.id}`,
    titulo: p.titulo.trim() || "",
    red: p.cuenta.red,
    producto: productoValido(p.productoDimerso) ?? v?.producto ?? null,
    negocio: p.negocioId ?? (v?.campana ? (negocioDe.get(v.campana) ?? null) : null),
    campanaId: p.campanaId ?? v?.campana ?? null,
    proyectoId: p.proyectoId,
    estado: p.estado,
    cuenta: p.cuenta.alias?.trim() || p.cuenta.usuario,
    momento: momento?.toISOString() ?? null,
    url: urlHttps(p.urlExterna),
  };
}

type DatosLeidos = Extract<ReturnType<typeof DatosCampana.safeParse>, { success: true }>["data"];

/** Las fechas del plan de una campaña que caen en el tramo y no están tapadas por una publicación real. */
function fechasDelPlan(campanaId: string, d: DatosLeidos, desde: string, hasta: string, reales: Set<string>): FechaDelPlan[] {
  const salida: FechaDelPlan[] = [];
  const conceptos = new Map(d.conceptos.map((c) => [c.id, c]));
  for (const e of d.calendario) {
    if (!DIA.test(e.fecha) || e.fecha < desde || e.fecha > hasta) continue;
    const red = ubicacion(e.ubicacion)?.red;
    if (!red || !esRed(red)) continue;
    const c = conceptos.get(e.conceptoId);
    if (reales.has(`entrada:${campanaId}:${e.id}`)) continue;
    if (c?.proyectoId && reales.has(`${c.proyectoId}|${red}|${e.fecha}`)) continue;
    salida.push({
      tipo: "plan",
      id: `plan:${campanaId}:${e.id}`,
      titulo: c?.nombre.trim() || "",
      red,
      producto: d.brief.productoDimerso,
      negocio: d.brief.negocioId,
      campanaId,
      proyectoId: c?.proyectoId ?? null,
      entradaId: e.id,
      ubicacion: e.ubicacion,
      seccion: c?.seccion ?? null,
      dia: e.fecha,
      hora: e.hora,
      hecho: e.hecho,
    });
  }
  return salida;
}

/**
 * Arma el calendario entre `desde` y `hasta` (AAAA-MM-DD, ambos incluidos). Las campañas archivadas no
 * aportan su plan, pero sus publicaciones reales sí se ven. Las pendientes sin hora van siempre (sin día).
 */
export function armarAgenda(campanas: FilaCampanaAgenda[], publicaciones: FilaPublicacionAgenda[], desde: string, hasta: string): Agenda {
  const vinculos = vinculosDeProyectos(campanas);
  const nombres = new Map(campanas.map((c) => [c.id, c.nombre]));
  const items: ItemAgenda[] = [];
  /** proyecto|red|día de cada publicación real: tapa la fecha del plan de ese video. */
  const reales = new Set<string>();
  const productoDe = new Map<string, ProductoDimerso | null>();
  const negocioDe = new Map<string, string | null>();
  for (const f of campanas) {
    const d = DatosCampana.safeParse(f.datos);
    productoDe.set(f.id, d.success ? d.data.brief.productoDimerso : null);
    negocioDe.set(f.id, d.success ? d.data.brief.negocioId : null);
  }

  for (const p of publicaciones) {
    const item = itemDePublicacion(p, desde, hasta, reales, vinculos, negocioDe);
    if (item) items.push(item);
  }

  const conAlgo = new Set(items.flatMap((i) => (i.campanaId ? [i.campanaId] : [])));
  for (const f of campanas) {
    if (f.estado === "archivada") continue;
    const leidos = DatosCampana.safeParse(f.datos);
    if (!leidos.success) continue;
    if (leidos.data.calendario.length) conAlgo.add(f.id);
    items.push(...fechasDelPlan(f.id, leidos.data, desde, hasta, reales));
  }

  const lista = [...campanas]
    .filter((f) => conAlgo.has(f.id))
    .sort((a, b) => b.actualizado.getTime() - a.actualizado.getTime())
    .map((f) => ({ id: f.id, nombre: nombres.get(f.id)?.trim() || "", producto: productoDe.get(f.id) ?? null, negocio: negocioDe.get(f.id) ?? null }));
  return { items, campanas: lista };
}

/** Lee la base y arma el calendario de ese tramo. */
export async function agendaDesdeLaBase(desde: string, hasta: string): Promise<Agenda> {
  const { db } = await import("../db");
  // Un día de margen a cada lado: la base guarda instantes y el tramo es en días de esta PC.
  const inicio = new Date(`${desde}T00:00:00`);
  inicio.setDate(inicio.getDate() - 1);
  const fin = new Date(`${hasta}T23:59:59`);
  fin.setDate(fin.getDate() + 1);
  const [campanas, publicaciones] = await Promise.all([
    db.campana.findMany({ select: { id: true, nombre: true, estado: true, datos: true, actualizado: true } }),
    db.publicacion.findMany({
      where: {
        OR: [
          { publicadaEn: { gte: inicio, lte: fin } },
          { publicadaEn: null, programada: { gte: inicio, lte: fin } },
          { publicadaEn: null, programada: null, estado: { in: ["pendiente", "borrador"] } },
          { prevista: { gte: inicio, lte: fin } },
          { publicadaEn: null, programada: null, prevista: null, estado: { in: ["publicada", "fallida", "cancelada", "procesando", "subiendo"] }, actualizado: { gte: inicio, lte: fin } },
        ],
      },
      select: {
        id: true, proyectoId: true, titulo: true, estado: true, programada: true, prevista: true, negocioId: true, campanaId: true, entradaId: true, publicadaEn: true, actualizado: true, productoDimerso: true, urlExterna: true,
        cuenta: { select: { red: true, usuario: true, alias: true } },
      },
      take: 3000,
    }),
  ]);
  return armarAgenda(campanas, publicaciones, desde, hasta);
}
