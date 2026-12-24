import { db } from "./db";

// El proyecto y sus versiones siguen resolviendo la plantilla original por slug.
export const clavePapeleraIdentidad = (slug: string) => "papelera.identidad." + slug;

export async function identidadesEliminadas() {
  const prefijo = clavePapeleraIdentidad("");
  const filas = await db.sistema.findMany({ where: { clave: { startsWith: prefijo } }, select: { clave: true } });
  return filas.map(({ clave }) => clave.slice(prefijo.length));
}
