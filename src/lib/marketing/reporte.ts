/**
 * «Cómo le va» a un negocio en un mes: lo publicado y sus cifras, los videos que más rinden, cada campaña
 * suya y el avance de sus metas. Las cifras salen de las publicaciones (vistas, me gusta… que trae la red o
 * anotó la persona) y de la lectura del experimento de cada campaña; nada se estima ni se inventa.
 *
 * `armarReporte` es puro (pruebas); `reporteDesdeLaBase` lee la base. Sólo servidor para lo segundo.
 */
import { DatosCampana, esTareaInterna } from "../anuncios/esquema";
import { ubicacion } from "../anuncios/catalogo";
import { avanceMeta, METRICAS_META, type MarketingNegocio, type MetricaMeta } from "./esquema";

export interface FilaCampanaReporte {
  id: string;
  nombre: string;
  estado: string;
  datos: unknown;
  actualizado: Date;
}

export interface FilaPublicacionReporte {
  negocioId?: string | null;
  campanaId?: string | null;
  prevista?: Date | null;
  creado?: Date;
  actualizado?: Date;
  id: string;
  proyectoId: string;
  cuentaId: string;
  titulo: string;
  estado: string;
  publicadaEn: Date | null;
  programada: Date | null;
  urlExterna: string | null;
  vistas: number | null;
  meGusta: number | null;
  comentarios: number | null;
  compartidos: number | null;
  red: string;
}

export interface Cifras {
  vistas: number;
  meGusta: number;
  comentarios: number;
  compartidos: number;
  /** Cuántas publicaciones tienen al menos una cifra: si son 0, «0 vistas» no quiere decir nada. */
  medidas: number;
  conVistas: number;
  conInteracciones: number;
}

export interface CampanaDelReporte {
  id: string;
  nombre: string;
  estado: string;
  ideas: number;
  conVideo: number;
  planeadas: number;
  publicadas: number;
  cifras: Cifras;
  /** De la lectura del experimento (a mano): suma de todas las ideas. null = nadie la cargó. */
  conversiones: number | null;
  gasto: { monto: number; moneda: string } | null;
}

export interface Reporte {
  mes: string;
  publicadas: number;
  programadas: number;
  fallidas: number;
  porRed: { red: string; publicadas: number; vistas: number | null }[];
  cifras: Cifras;
  mejores: { id: string; titulo: string; red: string; vistas: number; meGusta: number; url: string | null; proyectoId: string }[];
  campanas: CampanaDelReporte[];
  metas: { id: string; metrica: MetricaMeta; nombre: string; objetivo: number; actual: number | null; porcentaje: number | null; sola: boolean }[];
  /** Lo planeado del mes que todavía no salió. */
  pendientes: number;
}

const vacias = (): Cifras => ({ vistas: 0, meGusta: 0, comentarios: 0, compartidos: 0, medidas: 0, conVistas: 0, conInteracciones: 0 });
function sumar(c: Cifras, p: FilaPublicacionReporte) {
  c.vistas += p.vistas ?? 0;
  c.meGusta += p.meGusta ?? 0;
  c.comentarios += p.comentarios ?? 0;
  c.compartidos += p.compartidos ?? 0;
  const interacciones = p.meGusta !== null || p.comentarios !== null || p.compartidos !== null;
  if (p.vistas !== null) c.conVistas++;
  if (interacciones) c.conInteracciones++;
  if (p.vistas !== null || interacciones) c.medidas++;
}

const dos = (n: number) => String(n).padStart(2, "0");
/** AAAA-MM de un instante, en la hora de esta PC (la misma del calendario). */
export function mesLocal(d: Date): string {
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}`;
}

/** Las métricas que Geeper puede contar sola, sin que la persona anote nada. */
const SOLAS: Partial<Record<MetricaMeta, (c: Cifras) => number>> = { vistas: (c) => c.vistas };

function resumenDeCampanas(
  delNegocio: Map<string, { fila: FilaCampanaReporte; d: DatosCampana }>,
  porCampana: Map<string, FilaPublicacionReporte[]>, mes: string,
) {
  const campanas: CampanaDelReporte[] = [];
  let pendientes = 0;
  for (const [id, { fila, d }] of delNegocio) {
    const suyas = porCampana.get(id) ?? [];
    const c = vacias();
    for (const p of suyas) sumar(c, p);
    const planeadas = d.calendario.filter((e) => !esTareaInterna(e) && e.fecha.startsWith(mes) && ubicacion(e.ubicacion));
    if (fila.estado !== "archivada") pendientes += planeadas.filter((e) => !e.hecho && !e.publicacionId).length;
    const lecturas = Object.values(d.prueba.resultados).map((r) => r.conversiones).filter((x): x is number => x !== null);
    campanas.push({
      id,
      nombre: fila.nombre,
      estado: fila.estado,
      ideas: d.conceptos.length,
      conVideo: d.conceptos.filter((x) => x.proyectoId).length,
      planeadas: planeadas.length,
      publicadas: suyas.length,
      cifras: c,
      conversiones: lecturas.length ? lecturas.reduce((a, b) => a + b, 0) : null,
      gasto: d.prueba.gasto !== null ? { monto: d.prueba.gasto, moneda: d.prueba.moneda } : null,
    });
  }
  campanas.sort((a, b) => b.publicadas - a.publicadas || b.cifras.vistas - a.cifras.vistas || a.nombre.localeCompare(b.nombre));
  return { campanas, pendientes };
}

function indexarCampanas(campanas: FilaCampanaReporte[], negocioId: string) {
  const delNegocio = new Map<string, { fila: FilaCampanaReporte; d: DatosCampana }>();
  // Una publicación del calendario tiene prioridad sobre el proyecto. Varios proyectos
  // compartidos pueden dejar clara la empresa sin identificar una campaña concreta.
  type Origen = { campana: string | null; negocio: string | null };
  const porPublicacion = new Map<string, Origen>();
  const porProyecto = new Map<string, Origen>();
  const previstas = new Map<string, Date>();
  function asociar(indice: Map<string, Origen>, clave: string, campana: string, negocio: string | null) {
    const previo = indice.get(clave);
    indice.set(clave, {
      campana: previo && previo.campana !== campana ? null : campana,
      negocio: previo && previo.negocio !== negocio ? null : negocio,
    });
  }
  for (const f of campanas) {
    const r = DatosCampana.safeParse(f.datos);
    if (!r.success) continue;
    const propio = r.data.brief.negocioId;
    if (propio === negocioId) delNegocio.set(f.id, { fila: f, d: r.data });
    for (const e of r.data.calendario) if (e.publicacionId && !esTareaInterna(e)) {
      asociar(porPublicacion, e.publicacionId, f.id, propio);
      if (!previstas.has(e.publicacionId)) previstas.set(e.publicacionId, new Date(`${e.fecha}T${e.hora}:00`));
    }
    for (const c of r.data.conceptos) if (c.proyectoId) asociar(porProyecto, c.proyectoId, f.id, propio);
  }
  return { delNegocio, porPublicacion, porProyecto, previstas };
}

function mejoresPublicaciones(publicadas: FilaPublicacionReporte[]) {
  return publicadas
    .filter((p) => p.vistas !== null)
    .sort((a, b) => (b.vistas ?? 0) - (a.vistas ?? 0) || (b.meGusta ?? 0) - (a.meGusta ?? 0))
    .slice(0, 5)
    .map((p) => ({ id: p.id, titulo: p.titulo, red: p.red, vistas: p.vistas ?? 0, meGusta: p.meGusta ?? 0, url: p.urlExterna?.startsWith("https://") ? p.urlExterna : null, proyectoId: p.proyectoId }));
}

/** Lo del negocio que salió, falló o está previsto ese mes, y a qué campaña corresponde lo publicado. */
function publicacionesDelMes({ negocioId, marketing: m, mes, ...op }: Parameters<typeof armarReporte>[0]) {
  const { delNegocio, porPublicacion, porProyecto, previstas } = indexarCampanas(op.campanas, negocioId);
  const porCampana = new Map<string, FilaPublicacionReporte[]>();
  const cuentas = new Set(m.cuentas);
  const delMes: FilaPublicacionReporte[] = [];
  for (const p of op.publicaciones) {
    const fecha = p.publicadaEn ?? p.programada ?? p.prevista ?? previstas.get(p.id) ?? (p.estado === "fallida" ? p.actualizado : null) ?? p.creado;
    if (!fecha || mesLocal(fecha) !== mes) continue;
    const asociado = porPublicacion.get(p.id) ?? porProyecto.get(p.proyectoId);
    const origen = { negocio: p.negocioId ?? asociado?.negocio, campana: p.campanaId ?? asociado?.campana };
    if (origen?.negocio ? origen.negocio !== negocioId : !cuentas.has(p.cuentaId)) continue;
    delMes.push(p);
    if (p.estado === "publicada" && origen?.campana) {
      const grupo = porCampana.get(origen.campana) ?? [];
      grupo.push(p);
      porCampana.set(origen.campana, grupo);
    }
  }
  return { delNegocio, delMes, porCampana };
}

export function armarReporte(op: {
  negocioId: string;
  marketing: MarketingNegocio;
  campanas: FilaCampanaReporte[];
  publicaciones: FilaPublicacionReporte[];
  mes: string;
}): Reporte {
  const { marketing: m, mes } = op;
  const { delNegocio, delMes, porCampana } = publicacionesDelMes(op);
  const publicadas = delMes.filter((p) => p.estado === "publicada");
  const cifras = vacias();
  const porRed = new Map<string, { publicadas: number; vistas: number | null }>();
  for (const p of publicadas) {
    sumar(cifras, p);
    const r = porRed.get(p.red) ?? { publicadas: 0, vistas: null };
    r.publicadas++;
    if (p.vistas !== null) r.vistas = (r.vistas ?? 0) + p.vistas;
    porRed.set(p.red, r);
  }

  const { campanas, pendientes } = resumenDeCampanas(delNegocio, porCampana, mes);
  const mejores = mejoresPublicaciones(publicadas);

  const metas = m.plan.metas.map((meta) => {
    const sola = !meta.producto ? SOLAS[meta.metrica] : undefined;
    if (sola && cifras.conVistas > 0) {
      const actual = sola(cifras);
      return { id: meta.id, metrica: meta.metrica, nombre: METRICAS_META[meta.metrica], objetivo: meta.objetivo, actual, porcentaje: Math.min(100, Math.round((actual / meta.objetivo) * 100)), sola: true };
    }
    const a = avanceMeta(meta, mes);
    return { id: meta.id, metrica: meta.metrica, nombre: METRICAS_META[meta.metrica], objetivo: meta.objetivo, ...a, sola: false };
  });

  return {
    mes,
    publicadas: publicadas.length,
    programadas: delMes.filter((p) => ["pendiente", "subiendo", "procesando"].includes(p.estado)).length,
    fallidas: delMes.filter((p) => p.estado === "fallida").length,
    porRed: [...porRed.entries()].map(([red, r]) => ({ red, ...r })).sort((a, b) => b.publicadas - a.publicadas),
    cifras,
    mejores,
    campanas,
    metas,
    pendientes,
  };
}

/** Lee la base y arma el reporte de ese negocio para el mes (AAAA-MM). */
export async function reporteDesdeLaBase(negocioId: string, mes: string): Promise<Reporte> {
  const { db } = await import("../db");
  const { leerMarketing } = await import("./disco");
  const [campanas, filas] = await Promise.all([
    db.campana.findMany({ select: { id: true, nombre: true, estado: true, datos: true, actualizado: true } }),
    db.publicacion.findMany({
      where: { estado: { not: "cancelada" } },
      select: {
        id: true, negocioId: true, campanaId: true, prevista: true, creado: true, actualizado: true, proyectoId: true, cuentaId: true, titulo: true, estado: true, publicadaEn: true, programada: true, urlExterna: true,
        vistas: true, meGusta: true, comentarios: true, compartidos: true, cuenta: { select: { red: true } },
      },
    }),
  ]);
  const publicaciones = filas.map(({ cuenta, ...p }) => ({ ...p, red: cuenta.red }));
  return armarReporte({ negocioId, marketing: leerMarketing(negocioId), campanas, publicaciones, mes });
}
