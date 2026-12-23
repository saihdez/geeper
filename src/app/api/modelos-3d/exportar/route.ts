import { z } from "zod";
import { FORMATOS_3D } from "@/lib/foto3d-catalogo";
import { manejar } from "@/lib/http";
import { ES_TOKEN } from "@/servicios/artcraft-motor/medios";
import { exportarModelo } from "@/servicios/modelos3d";

export const dynamic = "force-dynamic";

const Pedido = z.object({ m: z.string().regex(ES_TOKEN), formato: z.enum(FORMATOS_3D).exclude(["glb"]) });

/** Un modelo de la biblioteca en FBX, OBJ (.zip) o STL: `?m=<token>&formato=`. Lo convierte Blender, unos segundos. */
export async function GET(req: Request) {
  return manejar(async () => {
    const { m, formato } = Pedido.parse(Object.fromEntries(new URL(req.url).searchParams));
    const { bytes, archivo } = await exportarModelo(m, formato, req.signal);
    return new Response(new Uint8Array(bytes), { headers: { "content-type": "application/octet-stream", "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(archivo)}`, "cache-control": "no-store", "x-content-type-options": "nosniff" } });
  });
}
