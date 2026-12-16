import { actualizarGeeper, estadoActualizacion } from "@/lib/actualizar-geeper";
import { json, manejar } from "@/lib/http";
import { exigirEstaPc } from "@/lib/solo-pc";

export const dynamic = "force-dynamic";

/** GET → si hay cambios nuevos en la rama remota (`?ahora=1` mira ya, sin esperar los 10 min). */
export async function GET(req: Request) {
  return manejar(async () => json(await estadoActualizacion(new URL(req.url).searchParams.get("ahora") === "1")));
}

/** POST → trae los cambios y deja Geeper andando con ellos. Sólo desde esta PC. */
export async function POST(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    return json(await actualizarGeeper());
  });
}
