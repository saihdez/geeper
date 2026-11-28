import { z } from "zod";
import { cancelar, pausar, reanudar, relanzar } from "@/lib/cola";
import { json, manejar } from "@/lib/http";

const ACCIONES = { relanzar, cancelar, pausar, reanudar } as const;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const { accion } = z.object({ accion: z.enum(["relanzar", "cancelar", "pausar", "reanudar"]) }).parse(await req.json());
    await ACCIONES[accion](id);
    return json({ ok: true });
  });
}
