import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { conNegocio } from "@/lib/pertenencia";
import { crearTablero, listarTableros } from "@/servicios/tableros";

export const dynamic = "force-dynamic";

/** Los tableros de ideas, del último que se tocó al más viejo. */
export async function GET() {
  return manejar(async () => {
    const tableros = await listarTableros();
    return json({
      tableros: conNegocio(tableros, (t) => `tableros:${t.id}`).map((t) => ({
        id: t.id,
        negocioId: t.negocioId,
        nombre: t.nombre,
        imagenes: t.piezas.filter((p) => p.tipo === "imagen").length,
        portada: t.piezas.flatMap((p) => (p.tipo === "imagen" ? [p.token] : [])).slice(0, 4),
        actualizado: t.actualizado,
      })),
    });
  });
}

/** Crea un tablero vacío. */
export async function POST(req: Request) {
  return manejar(async () => {
    const { nombre } = z.object({ nombre: z.string() }).parse(await req.json());
    return json({ tablero: await crearTablero(nombre) }, 201);
  });
}
