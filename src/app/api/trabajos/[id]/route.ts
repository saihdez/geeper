import { z } from "zod";
import { cancelar, pausar, reanudar, relanzar } from "@/lib/cola";
import { db } from "@/lib/db";
import { json, manejar } from "@/lib/http";
import { avisarCambioDeCampanas } from "@/servicios/consola-dimerso/enviar";

const ACCIONES = { relanzar, cancelar, pausar, reanudar } as const;

export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const { accion } = z.object({ accion: z.enum(["relanzar", "cancelar", "pausar", "reanudar"]) }).parse(await req.json());
    await ACCIONES[accion](id);
    if (accion === "cancelar") {
      // Una subida cancelada desde aquí tampoco puede seguir figurando como que «sale solo».
      const r = await db.publicacion.updateMany({ where: { trabajoId: id, estado: { in: ["pendiente", "subiendo", "procesando"] } }, data: { estado: "cancelada", error: "Cancelado por la persona" } });
      if (r.count) avisarCambioDeCampanas();
    }
    return json({ ok: true });
  });
}
