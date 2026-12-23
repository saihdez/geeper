import { z } from "zod";
import { json, jsonError, manejar } from "@/lib/http";
import { borrarProyecto, cambiarProyecto, leerProyecto } from "@/servicios/shady/proyectos";

export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ id: string }> };

export async function GET(_req: Request, { params }: Ctx) {
  return manejar(async () => {
    const p = leerProyecto((await params).id);
    return p ? json(p) : await jsonError("Ese proyecto ya no existe.", 404);
  });
}

const Cambios = z.object({ nombre: z.string().max(200).optional(), instrucciones: z.string().max(20_000).optional() });

/** Renombra o guarda las instrucciones: { nombre?, instrucciones? }. */
export async function PATCH(req: Request, { params }: Ctx) {
  return manejar(async () => json(cambiarProyecto((await params).id, Cambios.parse(await req.json()))));
}

/** Borra el proyecto; sus conversaciones quedan sueltas. */
export async function DELETE(_req: Request, { params }: Ctx) {
  return manejar(async () => {
    borrarProyecto((await params).id);
    return json({ ok: true });
  });
}
