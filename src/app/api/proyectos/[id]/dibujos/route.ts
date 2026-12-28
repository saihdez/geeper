import { db } from "@/lib/db";
import { json, manejar } from "@/lib/http";
import { esperaDibujos, seguirConDibujos } from "@/servicios/dibujos";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

/** ¿El video espera a que la persona apruebe sus dibujos? */
export async function GET(_req: Request, ctx: Ctx) {
  return manejar(async () => {
    const { slug } = await db.proyecto.findUniqueOrThrow({ where: { id: (await ctx.params).id }, select: { slug: true } });
    return json({ espera: await esperaDibujos(slug) });
  });
}

/** Los aprueba: sigue lo que faltaba (animar y crear el video). */
export async function POST(_req: Request, ctx: Ctx) {
  return manejar(async () => json(await seguirConDibujos((await ctx.params).id), 202));
}
