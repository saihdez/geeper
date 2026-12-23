import { ES_TOKEN, leerMedio, quitarMedio } from "@/servicios/artcraft-motor/medios";
import { json, jsonError, manejar } from "@/lib/http";
import { cancelarImagenShady, leerTrabajoImagen } from "@/servicios/shady/imagenes";

export const dynamic = "force-dynamic";

/** Cómo va un pedido: `{ trabajo: { estado, etapa, progreso, error, pedido, medios, … } }`. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const trabajo = await leerTrabajoImagen(id);
    return trabajo ? json({ trabajo }) : jsonError("Ese pedido ya no está.", 404);
  });
}

/** Con el id de un pedido que no terminó, lo cancela; con el de una imagen («m_…»), la quita de «Tus imágenes» (el archivo se queda). */
export async function DELETE(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const { id } = await ctx.params;
    if (ES_TOKEN.test(id)) {
      // Sólo las que hizo ShadyAI: las demás de la biblioteca no se tocan desde aquí.
      const m = await leerMedio(id);
      if (!m?.trabajo || !(await leerTrabajoImagen(m.trabajo))) return jsonError("Esa imagen ya no está.", 404);
      await quitarMedio(id);
      return json({ ok: true });
    }
    if (!(await leerTrabajoImagen(id))) return jsonError("Ese pedido ya no está.", 404);
    await cancelarImagenShady(id);
    return json({ ok: true });
  });
}
