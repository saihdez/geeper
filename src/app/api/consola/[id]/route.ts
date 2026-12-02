import { borrarJuegoConsola, cambiosConsola, IdConsola, leerIndice, leerMeta } from "@/lib/consola";
import { json, manejar } from "@/lib/http";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Un juego de consola: lo que se sabe del disco, sus texturas y sonidos y cuáles ya tienen tu versión. */
export async function GET(_req: Request, ctx: Ctx) {
  return manejar(async () => {
    const id = IdConsola.parse((await ctx.params).id);
    const meta = await leerMeta(id);
    const indice = meta.estado === "listo" ? await leerIndice(id) : null;
    return json({ meta, indice, cambios: indice ? await cambiosConsola(id) : {} });
  });
}

/** Lo quita de Geeper (la copia del disco y tus cambios). */
export async function DELETE(_req: Request, ctx: Ctx) {
  return manejar(async () => {
    const id = IdConsola.parse((await ctx.params).id);
    await leerMeta(id);
    await borrarJuegoConsola(id);
    return json({ ok: true });
  });
}
