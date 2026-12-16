import { fichaApp } from "@/lib/ficha-apps";
import { json, jsonError, manejar } from "@/lib/http";

export const dynamic = "force-dynamic";

/** La ficha de una app de Apps, en español (ficha-apps.ts). */
export async function GET(_req: Request, ctx: { params: Promise<{ app: string }> }) {
  return manejar(async () => {
    const f = await fichaApp((await ctx.params).app);
    return f ? json(f) : await jsonError("No conozco esa app", 404);
  });
}
