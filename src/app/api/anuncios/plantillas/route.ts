import { db } from "@/lib/db";
import { json, manejar } from "@/lib/http";
import { construirCampana } from "@/lib/paquetes/aplicar";
import { avisarCambioDeCampanas } from "@/servicios/consola-dimerso/enviar";

export const dynamic = "force-dynamic";

/** Crea una campaña desde una plantilla (producto, plataformas y calendario). No sube ni genera nada. */
export async function POST(req: Request) {
  return manejar(async () => {
    const plan = construirCampana(await req.json());
    const c = await db.campana.create({ data: { nombre: plan.nombre, datos: plan.datos as object } });
    avisarCambioDeCampanas();
    return json({ campana: { id: c.id } }, 201);
  });
}
