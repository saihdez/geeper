import { z } from "zod";
import { db } from "@/lib/db";
import { json, manejar } from "@/lib/http";
import { asignarCuenta } from "@/lib/marketing/disco";
import { leerNegocios } from "@/lib/perfil-disco";
import { obtenerPlantilla } from "@/lib/plantillas";
import { cuentaPublica, desconectar } from "@/servicios/redes/cuentas";
import { guardarOpciones } from "@/servicios/redes/opciones-cuenta";

const Cambios = z.object({
  alias: z.string().trim().max(80).nullable().optional(),
  plantilla: z.string().trim().max(80).nullable().optional(),
  /** Los negocios de esta cuenta (Mi negocio → Marketing → cuentas). Vacío = de ninguno. */
  negocios: z.array(z.string().max(60)).max(20).optional(),
  /** Cómo publica (sólo lo que cambia); se valida en opciones.ts. */
  publicar: z.record(z.string(), z.unknown()).optional(),
});

/** Renombrar (alias), fijar la plantilla sugerida o decir de qué negocios es. Texto vacío = quitar. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const c = Cambios.parse(await req.json());
    const data: { alias?: string | null; plantilla?: string | null } = {};
    if (c.alias !== undefined) data.alias = c.alias || null;
    if (c.plantilla !== undefined) {
      data.plantilla = c.plantilla || null;
      if (data.plantilla) await obtenerPlantilla(data.plantilla);
    }
    const fila = await db.cuenta.update({ where: { id }, data });
    if (c.publicar) await guardarOpciones(id, c.publicar);
    if (c.negocios) {
      const existen = new Set(leerNegocios().negocios.map((n) => n.id));
      const malo = c.negocios.find((n) => !existen.has(n));
      if (malo) return json({ error: "Ese negocio no existe." }, 400);
      asignarCuenta(id, c.negocios);
    }
    return json({ cuenta: cuentaPublica(fila) });
  });
}

/** Revoca en la red (si se puede), borra los tokens y deja la cuenta «desconectada» con su historial. */
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const { id } = await ctx.params;
    await desconectar(id);
    return json({ ok: true });
  });
}
