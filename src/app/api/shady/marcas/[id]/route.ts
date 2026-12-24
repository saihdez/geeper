import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { marcarTarea, olvidarTarea } from "@/servicios/shady/historial";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

const Cambios = z.object({ fijada: z.boolean().optional(), titulo: z.string().trim().min(1).max(200).optional() });

/** Fija o renombra una tarea en el historial. */
export async function PATCH(req: Request, { params }: Ctx) {
  return manejar(async () => json(marcarTarea((await params).id, Cambios.parse(await req.json()))));
}

export async function DELETE(_req: Request, { params }: Ctx) {
  return manejar(async () => {
    olvidarTarea((await params).id);
    return json({ ok: true });
  });
}
