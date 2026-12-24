import { json, manejar } from "@/lib/http";
import { contextoDeProyecto } from "@/servicios/shady/proyectos";

export const dynamic = "force-dynamic";

/** Lo que se antepone a cada conversación del proyecto: { texto, recortado }. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return manejar(async () => json(contextoDeProyecto((await params).id)));
}
