import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { crearProyecto, listarProyectos } from "@/servicios/shady/proyectos";

export const dynamic = "force-dynamic";

/** Los proyectos, cada uno con sus conversaciones. */
export async function GET() {
  return manejar(async () => json({ proyectos: listarProyectos() }));
}

/** Crea un proyecto: { nombre }. */
export async function POST(req: Request) {
  return manejar(async () => json(crearProyecto(z.object({ nombre: z.string().max(200) }).parse(await req.json()).nombre)));
}
