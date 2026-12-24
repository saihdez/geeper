import { z } from "zod";
import { db } from "@/lib/db";
import { json, manejar } from "@/lib/http";
import { leerNegocios } from "@/lib/perfil-disco";
import { anotarNegocio } from "@/lib/pertenencia";

export const dynamic = "force-dynamic";

const Pedido = z.object({ clave: z.string().regex(/^[a-z0-9]+:[\w.-]{1,120}$/i), negocioId: z.string().max(60).nullable() });

/** Dice de qué marca es algo ya hecho (`clave` de la Biblioteca); null: de ninguna. */
export async function POST(req: Request) {
  return manejar(async () => {
    const { clave, negocioId } = Pedido.parse(await req.json());
    if (negocioId && !leerNegocios().negocios.some((n) => n.id === negocioId)) throw new Error("Esa marca ya no existe. Recarga la página.");
    if (clave.startsWith("videos:")) await db.proyecto.update({ where: { id: clave.slice(7) }, data: { negocioId } });
    else anotarNegocio(clave, negocioId);
    return json({ ok: true });
  });
}
