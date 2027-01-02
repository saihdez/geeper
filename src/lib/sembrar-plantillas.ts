/**
 * Los estilos con los que arranca una instalación (`pnpm run setup` y cada arranque de la app de escritorio).
 * No pisa uno que la persona ya editó: crea los que faltan. Sólo servidor.
 */
import type { db as Base } from "./db";
import { llano } from "./memoria";
import { leerNegocios } from "./perfil-disco";
import { PLANTILLAS_INICIALES } from "./plantillas";
import { DatosPlantilla } from "./plantillas-esquema";
import { ESTILO_INICIAL } from "./presets";

/** Para cualquiera. El del canal «GTA VI Shorts» era de una persona: se queda donde ya esté, pero no se reparte. */
export const PLANTILLAS_PARA_TODOS = PLANTILLAS_INICIALES.filter((p) => p.slug === ESTILO_INICIAL);

/**
 * Hasta la 0.1.131 el estilo neutro venía con el nombre «Dimerso», y los videos de quien no puso el suyo terminaban
 * con él. Se quita si sigue como venía y nadie aquí tiene un perfil con ese nombre.
 */
export function sinMarcaAjena(fila: { nombre: string; datos: unknown }, perfiles: string[]): { nombre: string; datos: DatosPlantilla } | null {
  const d = DatosPlantilla.safeParse(fila.datos);
  if (!d.success || perfiles.some((n) => llano(n) === "dimerso")) return null;
  if (d.data.marca.texto !== "Dimerso" || d.data.marca.logo || d.data.tarjetaFinal.titulo !== "Dimerso") return null;
  const nuevo = PLANTILLAS_PARA_TODOS[0]!;
  return {
    nombre: fila.nombre === "Dimerso" ? nuevo.nombre : fila.nombre,
    datos: { ...d.data, marca: nuevo.datos.marca, tarjetaFinal: nuevo.datos.tarjetaFinal, cta: d.data.cta === "Síguenos para más" ? "" : d.data.cta },
  };
}

export async function sembrarPlantillas(db: typeof Base): Promise<void> {
  for (const p of PLANTILLAS_PARA_TODOS) await db.plantilla.upsert({ where: { slug: p.slug }, create: p, update: {} });
  const fila = await db.plantilla.findUnique({ where: { slug: ESTILO_INICIAL } });
  const limpia = fila && sinMarcaAjena(fila, leerNegocios().negocios.map((n) => n.nombre));
  if (limpia) await db.plantilla.update({ where: { slug: ESTILO_INICIAL }, data: limpia });
}
