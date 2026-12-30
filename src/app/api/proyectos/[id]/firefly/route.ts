import { db } from "@/lib/db";
import { json, manejar } from "@/lib/http";
import { versionDeProyecto } from "@/lib/render";
import { dirProyecto } from "@/lib/rutas";
import { descargasNuevas, PedidoDescarga, ponerDescarga } from "@/servicios/firefly";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** `?desde=<ms>`: lo que llegó a Descargas desde que se abrió el panel. */
export async function GET(req: Request, ctx: Ctx) {
  return manejar(async () => {
    await db.proyecto.findUniqueOrThrow({ where: { id: (await ctx.params).id }, select: { id: true } });
    const desde = PedidoDescarga.shape.desde.parse(Number(new URL(req.url).searchParams.get("desde") ?? NaN));
    return json({ descargas: await descargasNuevas(desde) });
  });
}

/** Pone una de esas descargas en su escena. */
export async function POST(req: Request, ctx: Ctx) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const pedido = PedidoDescarga.parse(await req.json());
    const fila = await db.proyecto.findUniqueOrThrow({ where: { id } });
    const version = await ponerDescarga({ id, dir: dirProyecto(fila.slug), p: (await versionDeProyecto(id)).p }, pedido, (l) => console.log(`[firefly] ${l}`));
    return json({ version }, 201);
  });
}
