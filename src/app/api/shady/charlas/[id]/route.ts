import { z } from "zod";
import { json, jsonError, manejar } from "@/lib/http";
import { borrarCharla, cambiarCharla, leerCharla } from "@/servicios/shady/historial";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  return manejar(async () => {
    const c = leerCharla((await params).id);
    return c ? json(c) : await jsonError("Esa conversación ya no existe.", 404);
  });
}

const Cambios = z.object({ fijada: z.boolean().optional(), titulo: z.string().trim().min(1).max(200).optional(), proyecto: z.string().max(40).nullable().optional() });

/** Fija o renombra la charla. */
export async function PATCH(req: Request, { params }: Ctx) {
  return manejar(async () => json(cambiarCharla((await params).id, Cambios.parse(await req.json()))));
}

export async function DELETE(_req: Request, { params }: Ctx) {
  return manejar(async () => {
    borrarCharla((await params).id);
    return json({ ok: true });
  });
}
