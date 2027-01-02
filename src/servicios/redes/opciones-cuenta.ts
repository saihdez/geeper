/** Las opciones de publicación de cada cuenta, guardadas en `Sistema` (una fila por cuenta). */
import { db } from "@/lib/db";
import { leerOpciones, usuariosDe, type OpcionesPublicar } from "./opciones";

const clave = (idCuenta: string) => `cuenta.publicar.${idCuenta}`;

function interpretar(valor: string | undefined): OpcionesPublicar {
  try {
    return leerOpciones(valor ? JSON.parse(valor) : {});
  } catch {
    return leerOpciones({});
  }
}

export async function opcionesDeCuentas(ids: string[], cliente: Pick<typeof db, "sistema"> = db): Promise<Map<string, OpcionesPublicar>> {
  const filas = await cliente.sistema.findMany({ where: { clave: { in: ids.map(clave) } } });
  const por = new Map(filas.map((f) => [f.clave, f.valor]));
  return new Map(ids.map((id) => [id, interpretar(por.get(clave(id)))]));
}

/** Lo que la red rechazaría al publicar se dice al guardar. */
export function revisarOpciones(o: OpcionesPublicar): void {
  const u = usuariosDe(o.colaboradores);
  if (u.length > 3) throw new Error("Instagram admite hasta 3 colaboradores.");
  const malo = u.find((x) => !/^[A-Za-z0-9._]{1,30}$/.test(x));
  if (malo) throw new Error(`«${malo}» no parece un usuario de Instagram.`);
}

/** Cambia sólo lo que viene en `cambios`. */
export async function guardarOpciones(idCuenta: string, cambios: Partial<OpcionesPublicar>): Promise<OpcionesPublicar> {
  const antes = (await opcionesDeCuentas([idCuenta])).get(idCuenta)!;
  const o = leerOpciones({ ...antes, ...cambios });
  revisarOpciones(o);
  const valor = JSON.stringify(o);
  await db.sistema.upsert({ where: { clave: clave(idCuenta) }, create: { clave: clave(idCuenta), valor }, update: { valor } });
  return o;
}
