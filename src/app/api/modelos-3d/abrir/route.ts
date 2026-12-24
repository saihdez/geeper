import { z } from "zod";
import { ES_TOKEN } from "@/servicios/artcraft-motor/medios";
import { json, manejar } from "@/lib/http";
import { abrirModeloEnBlender } from "@/servicios/modelos3d";

export const dynamic = "force-dynamic";

/** Abre un modelo 3D de la biblioteca en Blender, con su ventana, en esta PC. */
export async function POST(req: Request) {
  return manejar(async () => {
    const { token } = z.object({ token: z.string().regex(ES_TOKEN) }).parse(await req.json());
    return json({ abierto: true, motivo: await abrirModeloEnBlender(token) });
  });
}
