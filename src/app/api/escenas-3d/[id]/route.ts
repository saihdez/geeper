import { json, manejar } from "@/lib/http";
import { eliminar } from "@/servicios/papelera";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/** Borra una escena 3D de la lista (los videos donde ya se usó la conservan: tienen su copia). */
export async function DELETE(_req: Request, ctx: Ctx) {
  return manejar(async () => {
    await eliminar(`3d:${(await ctx.params).id}`);
    return json({ ok: true });
  });
}
