import { json, manejar } from "@/lib/http";
import { abrirDiseno, guardarDiseno, volverAlGuiado } from "@/lib/webs/disco";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Lo que abre el editor visual: su proyecto (o la web guiada en HTML) y los bloques del catálogo. */
export async function GET(_req: Request, ctx: Ctx) {
  return manejar(async () => json(await abrirDiseno((await ctx.params).id)));
}

/** Guarda el diseño y vuelve a armar el sitio descargable. */
export async function PUT(req: Request, ctx: Ctx) {
  return manejar(async () => {
    const web = await guardarDiseno((await ctx.params).id, await req.json());
    return json({ ok: true, actualizada: web.actualizada });
  });
}

/** Vuelve a la web guiada; el diseño a mano se guarda aparte. */
export async function DELETE(_req: Request, ctx: Ctx) {
  return manejar(async () => json({ web: await volverAlGuiado((await ctx.params).id) }));
}
