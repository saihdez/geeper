import { notasApp } from "@/lib/ficha-apps";
import { json, manejar } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Qué cambió en las últimas versiones de una app (de sus releases en GitHub). */
export async function GET(_req: Request, ctx: { params: Promise<{ app: string }> }) {
  return manejar(async () => json(await notasApp((await ctx.params).app)));
}
