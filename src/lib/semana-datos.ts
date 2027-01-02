/** Junta de la base lo que necesita «Tu semana» (semana.ts). Sólo lee; sin red ni GPU. */
import { DatosCampana } from "./anuncios/esquema";
import { siguientes } from "./asistente";
import { avanceNegocio, pasoPendiente } from "./avance-negocio";
import { db } from "./db";
import { porRed } from "./estadisticas/cifras";
import { memoriaActiva } from "./memoria-disco";
import { alcance, negocioActivo } from "./negocios";
import { leerNegocios } from "./perfil-disco";
import { videosPublicados } from "./estadisticas/vista";
import { tuSemana, type PuntoSemana } from "./semana";

const nombreCuenta = (c: { alias: string | null; usuario: string }) => c.alias?.trim() || c.usuario;
const CUENTA = { select: { alias: true, usuario: true } } as const;

export async function semanaDesdeLaBase(ahora = new Date()): Promise<PuntoSemana[]> {
  // Lo planeado y lo publicado, de la marca en uso (y lo que no dice de quién es). Lo que falló se avisa siempre.
  const lista = leerNegocios();
  const activa = negocioActivo(lista);
  const ids = activa && alcance(lista, activa.id);
  const suyo = (id?: string | null) => !ids || !id || ids.has(id);
  const [fallidas, programadas, reconectar, campanas, recomendaciones, videos] = await Promise.all([
    db.publicacion.findMany({ where: { estado: "fallida" }, orderBy: { actualizado: "desc" }, take: 5, include: { cuenta: CUENTA } }),
    db.publicacion.findMany({ where: { programada: { gt: ahora }, estado: { notIn: ["cancelada", "fallida"] } }, orderBy: { programada: "asc" }, take: 40, include: { cuenta: CUENTA } }),
    db.cuenta.findMany({ where: { estado: "reconectar" }, select: { id: true, alias: true, usuario: true } }),
    db.campana.findMany({ select: { id: true, nombre: true, estado: true, datos: true } }),
    siguientes(),
    videosPublicados(ahora),
  ]);
  // «Repetir lo que funcionó»: la misma regla que en Resultados (el primero de una red, con datos suficientes).
  const mejor = porRed(videos.filter((v) => suyo(v.negocioId)), ahora).map((g) => g.videos[0]!).find((v) => !v.r.pocosDatos && v.r.vistas !== null);
  const activo = memoriaActiva();
  return tuSemana({
    ahora,
    fallidas: fallidas.map((p) => ({ id: p.id, proyectoId: p.proyectoId, titulo: p.titulo, cuenta: nombreCuenta(p.cuenta), actualizado: p.actualizado })),
    programadas: programadas.filter((p) => suyo(p.negocioId)).map((p) => ({ id: p.id, proyectoId: p.proyectoId, titulo: p.titulo, cuenta: nombreCuenta(p.cuenta), programada: p.programada! })),
    reconectar: reconectar.map((c) => ({ id: c.id, cuenta: nombreCuenta(c) })),
    campanas: campanas.flatMap((c) => {
      const d = DatosCampana.safeParse(c.datos);
      return d.success && suyo(d.data.brief.negocioId) ? [{ id: c.id, nombre: c.nombre, estado: c.estado, calendario: d.data.calendario, conceptos: d.data.conceptos }] : [];
    }),
    recomendaciones,
    mejor: mejor ? { titulo: mejor.titulo } : null,
    negocio: activo ? pasoPendiente(activo.negocio.nombre, avanceNegocio(activo.negocio, activo.memoria)) : null,
  });
}
