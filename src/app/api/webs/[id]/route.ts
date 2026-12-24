import { ocultarTareaWeb, tareasWeb } from "@/servicios/webs/tareas";
import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { Accion } from "@/lib/webs/acciones";
import { borrarWeb, cambiarWeb, deshacerWeb, hayParaDeshacer, leerWeb, quedaRelleno } from "@/servicios/webs/disco";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

const respuesta = async (id: string, web: Awaited<ReturnType<typeof leerWeb>>) =>
  json({ web, deshacer: await hayParaDeshacer(id), relleno: web.libre ? await quedaRelleno(id) : false });

export async function GET(_req: Request, ctx: Ctx) {
  return manejar(async () => {
    const { id } = await ctx.params;
    return respuesta(id, await leerWeb(id));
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
    const { id } = await ctx.params;
    await borrarWeb(id);
    for (const tarea of tareasWeb()) if (tarea.id === id) ocultarTareaWeb(tarea.tarea);
    return json({ ok: true });
  });
}
