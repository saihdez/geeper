/**
 * Resumen de las campañas de anuncios para la consola Dimerso (contrato campaigns/v1, campanas.ts).
 *
 * Sólo viajan nombres, conteos y resultados: estado, producto, marca, objetivo, ubicaciones, en qué
 * paso va, cuántas ideas y videos, la revisión, la prueba y el gasto. Del brief no sale nada más (ni
 * audiencia, ni oferta, ni afirmaciones, ni guiones): por eso el resumen se arma campo por campo y
 * nunca copiando objetos de la campaña.
 */
import { OBJETIVOS, ubicacion } from "../anuncios/catalogo";
import { DatosCampana, EstadoCampana, datosVacios } from "../anuncios/esquema";
import { leerPrueba } from "../anuncios/lectura";
import { tamanoMuestra } from "../anuncios/muestra";
import type { Revision } from "../anuncios/revision";
import { siguientePaso } from "../anuncios/siguiente";
import { MAXIMO_BYTES_RESUMEN, VERSION_CAMPANAS, resumenCampanas, type CampanaResumida, type ResumenCampanas } from "./campanas";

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

/**
 * El resumen completo, validado con el esquema del contrato. Si hay más de 500 campañas o el cuerpo
 * pasa del máximo, quedan las actualizadas más recientemente.
 */
export function armarResumen(campanas: CampanaResumida[], ahora = new Date()): ResumenCampanas {
  const orden = [...campanas].sort((a, b) => b.actualizado.localeCompare(a.actualizado)).slice(0, MAX_CAMPANAS);
  let r: ResumenCampanas = { version: VERSION_CAMPANAS, origen: "geeper", generado: ahora.toISOString(), campanas: orden };
  while (r.campanas.length && Buffer.byteLength(JSON.stringify(r)) > MAXIMO_BYTES_RESUMEN) r = { ...r, campanas: r.campanas.slice(0, -1) };
  return resumenCampanas.parse(r);
}

/** Lee todas las campañas de la base y arma el resumen. */
export async function resumenDesdeLaBase(ahora = new Date()): Promise<ResumenCampanas> {
  const [{ db }, { revisionDe }] = await Promise.all([import("../db"), import("../anuncios/servicio")]);
  const filas = await db.campana.findMany({ orderBy: [{ actualizado: "desc" }], take: MAX_CAMPANAS });
  const campanas: CampanaResumida[] = [];
  for (const f of filas) {
    const d = DatosCampana.safeParse(f.datos);
    const revision = await revisionDe(d.success ? d.data : datosVacios());
    campanas.push(resumirCampana(f, revision));
  }
  return armarResumen(campanas, ahora);
}
