/**
 * El resumen de campañas armado con lo que hay en la base. Va aparte de resumen.ts (que es puro) porque necesita la
 * revisión de cada campaña (anuncios/servicio.ts), y ese servicio, por las estadísticas, ya usa resumen.ts.
 */
import { datosVacios, DatosCampana } from "@/lib/anuncios/esquema";
import { DIAS_PASADOS_CALENDARIO, type CampanaResumida, type ResumenCampanas } from "@/lib/consola-dimerso/campanas";
import { armarResumen, COLUMNAS_RESUMEN, MAX_CAMPANAS, planDelCalendario, publicacionesDelCalendario, resumirCampana } from "@/lib/consola-dimerso/resumen";

/** Lee todas las campañas y las publicaciones del calendario de la base y arma el resumen. */
export async function resumenDesdeLaBase(ahora = new Date()): Promise<ResumenCampanas> {
  const [{ db }, { revisionDe }, { vinculosDeProyectos }] = await Promise.all([import("@/lib/db"), import("../anuncios/servicio"), import("@/lib/consola-dimerso/producto")]);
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
    where: { OR: [{ actualizado: { gte: desde } }, { programada: { gte: desde } }, { prevista: { gte: desde } }] },
    select: { ...COLUMNAS_RESUMEN, cuenta: { select: { red: true, usuario: true, alias: true } } },
  });
  const reales = publicacionesDelCalendario(pubs, vinculosDeProyectos(filas), ahora);
  // Las reales primero: si no caben todas, se recortan antes las fechas del plan.
  return armarResumen(campanas, [...reales, ...planDelCalendario(filas, reales, ahora)], ahora);
}
