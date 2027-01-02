import { json, manejar } from "@/lib/http";
import { enIdiomaDatos } from "@/lib/frases-datos";
import { abrirDiseno, guardarDiseno, volverAlGuiado } from "@/servicios/webs/disco";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** Lo que abre el editor visual: su proyecto (o la web guiada en HTML) y los bloques del catálogo. */
export async function GET(_req: Request, ctx: Ctx) {
  return manejar(async () => {
    const d = await abrirDiseno((await ctx.params).id);
    return json({
      ...d,
      bloques: await Promise.all(d.bloques.map(async (b) => ({ ...b, nombre: await enIdiomaDatos(b.nombre), categoria: await enIdiomaDatos(b.categoria) }))),
      plantillas: await Promise.all(d.plantillas.map(async (p) => ({ ...p, nombre: await enIdiomaDatos(p.nombre), descripcion: await enIdiomaDatos(p.descripcion) }))),
    });
  });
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
