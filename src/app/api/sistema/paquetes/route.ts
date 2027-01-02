import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { estadoPaquetes, instalarPaquetes, PERMITIDOS } from "@/lib/paquetes-sistema";

export const dynamic = "force-dynamic";

const Paquetes = z.array(z.string().refine((p) => PERMITIDOS.has(p), "Esa pieza no se puede instalar desde Geeper.")).min(1).max(8);

/** GET ?paquetes=a,b → si Geeper puede instalarlos solo y en qué va la instalación. */
export async function GET(req: Request) {
  return manejar(async () => {
    const paquetes = Paquetes.parse((new URL(req.url).searchParams.get("paquetes") ?? "").split(",").filter(Boolean));
    return json(await estadoPaquetes(paquetes));
  });
}

/** POST { paquetes } → empieza a instalarlos como administrador; el avance sale en GET. */
export async function POST(req: Request) {
  return manejar(async () => {
    const { paquetes } = z.object({ paquetes: Paquetes }).strict().parse(await req.json());
    return json(await instalarPaquetes(paquetes), 202);
  });
}
