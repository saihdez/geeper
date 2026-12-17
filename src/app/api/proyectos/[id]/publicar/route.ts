import { json, manejar } from "@/lib/http";
import { publicarRender } from "@/lib/publicar-render";

/** Publica un render aprobado en una o varias cuentas (src/lib/publicar-render.ts). */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const { id } = await ctx.params;
    return json({ publicaciones: await publicarRender(id, await req.json()) }, 201);
  });
}
