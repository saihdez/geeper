import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { guardarCharla, leerMarcas, listarCharlas, MensajeGuardado } from "@/servicios/shady/historial";

export const dynamic = "force-dynamic";

/** Las charlas guardadas (sin sus mensajes) y las marcas de las tareas. */
export async function GET() {
  return manejar(async () => json({ charlas: listarCharlas(), marcas: leerMarcas() }));
}

const Pedido = z.object({ id: z.string().max(40).optional(), motor: z.string().max(120), mensajes: z.array(MensajeGuardado).max(400), proyecto: z.string().max(40).optional() });

/** Guarda una charla (sin id, crea una nueva). */
export async function POST(req: Request) {
  return manejar(async () => json(guardarCharla(Pedido.parse(await req.json()))));
}
