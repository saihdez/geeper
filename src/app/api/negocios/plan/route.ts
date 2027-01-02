import { z } from "zod";
import { avisarCambioDeCampanas } from "@/servicios/consola-dimerso/enviar";
import { db } from "@/lib/db";
import { json, manejar } from "@/lib/http";
import { leerMarketing } from "@/lib/marketing/disco";
import { campanaDelMes } from "@/lib/marketing/plan";
import { leerNegocios } from "@/lib/perfil-disco";
import { productoDelUsuario } from "@/servicios/productos";

export const dynamic = "force-dynamic";

/** «Crear la campaña del mes» de un negocio (src/lib/marketing/plan.ts). No genera videos ni publica nada. */
export async function POST(req: Request) {
  return manejar(async () => {
    const { negocio: id, inicio } = z.object({ negocio: z.string().min(1), inicio: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }).parse(await req.json());
    const negocio = leerNegocios().negocios.find((n) => n.id === id);
    if (!negocio) throw new Error("Ese negocio ya no existe. Recarga la página.");
    const m = leerMarketing(id);
    const producto = m.productoDimerso ? await productoDelUsuario(m.productoDimerso) : null;
    const plan = campanaDelMes(negocio, m, { inicio }, producto);
    const c = await db.campana.create({ data: { nombre: plan.nombre, datos: plan.datos as object } });
    avisarCambioDeCampanas();
    return json({ campana: { id: c.id } }, 201);
  });
}
