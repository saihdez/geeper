import { json, manejar } from "@/lib/http";
import { versionDeProyecto } from "@/lib/render";

/** Los efectos animados que tiene puestos el video. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const { id } = await ctx.params;
    return json({ animados: (await versionDeProyecto(id)).p.animados ?? [] });
  });
}
