import { leerContenido } from "@/lib/contenido-web";
import { json, manejar } from "@/lib/http";
import { negocioDeMarca } from "@/lib/memoria-disco";
import { conNegocio } from "@/lib/pertenencia";
import { crearWeb, listarWebs, NuevaWeb } from "@/servicios/webs/disco";

export const dynamic = "force-dynamic";
// Con una marca que tiene página, se abre y se fotografía: tarda cerca de medio minuto.
export const maxDuration = 300;

export async function GET() {
  return manejar(async () => json({ webs: conNegocio(await listarWebs(), (w) => `webs:${w.id}`, (w) => negocioDeMarca(w.nombre)?.id) }));
}

export async function POST(req: Request) {
  return manejar(async () => {
    const web = await crearWeb(NuevaWeb.parse(await req.json()), leerContenido);
    return json({ id: web.id }, 201);
  });
}
