import { db } from "@/lib/db";
import { json, manejar } from "@/lib/http";
import { construirCampana } from "@/lib/paquetes/aplicar";
import { avisarCambioDeCampanas } from "@/servicios/consola-dimerso/enviar";
import { productoDelUsuario } from "@/servicios/productos";

export const dynamic = "force-dynamic";

/** Crea una campaña desde una plantilla (producto, plataformas y calendario). No sube ni genera nada. */
export async function POST(req: Request) {
  return manejar(async () => {
    const pedido = (await req.json()) as { producto?: unknown };
    // Lo que dice el producto se vuelve a leer de su repo aquí: no se confía en lo que manda la pantalla.
    const info = typeof pedido.producto === "string" ? await productoDelUsuario(pedido.producto) : null;
    if (!info) throw new Error("Ese producto ya no está entre tus repos. Recarga la página.");
    const plan = construirCampana(pedido, info);
    const c = await db.campana.create({ data: { nombre: plan.nombre, datos: plan.datos as object } });
    avisarCambioDeCampanas();
    return json({ campana: { id: c.id } }, 201);
  });
}
