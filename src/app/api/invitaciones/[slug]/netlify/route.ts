import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { publicarInvitacionNetlify } from "@/servicios/invitaciones/netlify";

export const dynamic = "force-dynamic";
export const maxDuration = 180;

type Ctx = { params: Promise<{ slug: string }> };

/** Publica la invitación en Netlify (o sube la versión nueva al mismo sitio). */
export async function POST(req: Request, ctx: Ctx) {
  return manejar(async () => {
    const { slug } = await ctx.params;
    const op = z.object({ nuevo: z.boolean().optional(), nombre: z.string().max(63).optional() }).parse(await req.json().catch(() => ({})));
    const r = await publicarInvitacionNetlify(slug, op);
    return json({ invitacion: r.inv, url: r.url, nueva: r.nueva, avisos: r.avisos });
  });
}
