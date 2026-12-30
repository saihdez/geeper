import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { Accion } from "@/lib/webs/acciones";
import { cambiarWeb, deshacerWeb, hayParaDeshacer, leerWeb, revisarSitio, revisarDiseno } from "@/servicios/webs/disco";
import { eliminar } from "@/servicios/papelera";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

const respuesta = async (id: string, web: Awaited<ReturnType<typeof leerWeb>>) =>
  json({ web, deshacer: await hayParaDeshacer(id), ...(await revisarDiseno(web)) });

export async function GET(req: Request, ctx: Ctx) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const web = await leerWeb(id);
    if (new URL(req.url).searchParams.has("revision")) return json(await revisarSitio(web));
    return respuesta(id, web);
  });
}

export async function PATCH(req: Request, ctx: Ctx) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const cuerpo: unknown = await req.json();
    if (z.object({ accion: z.literal("deshacer") }).safeParse(cuerpo).success) return respuesta(id, await deshacerWeb(id));
    return respuesta(id, await cambiarWeb(id, Accion.parse(cuerpo)));
  });
}

export async function DELETE(_req: Request, ctx: Ctx) {
  return manejar(async () => {
    await eliminar(`webs:${(await ctx.params).id}`);
    return json({ ok: true });
  });
}
