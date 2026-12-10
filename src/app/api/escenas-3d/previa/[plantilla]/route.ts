import fs from "node:fs/promises";
import path from "node:path";
import { ACABADOS_3D, OBJETOS_3D, PERSONAJES_3D, PLANTILLAS_3D } from "@/lib/escenas3d-catalogo";
import { RAIZ_REPO } from "@/lib/rutas";

export const dynamic = "force-dynamic";

/**
 * Muestra de una plantilla (py/blender/previas/<plantilla>.mp4) o la miniatura de un personaje, de un objeto o
 * de un aspecto (`personaje-<id>` / `objeto-<id>` / `aspecto-<id>` → previas/<nombre>.jpg). Vienen con Geeper.
 */
export async function GET(_req: Request, ctx: { params: Promise<{ plantilla: string }> }) {
  const { plantilla } = await ctx.params;
  const esImagen = ACABADOS_3D.some((a) => `aspecto-${a.id}` === plantilla) || PERSONAJES_3D.some((p) => `personaje-${p.id}` === plantilla) || OBJETOS_3D.some((o) => `objeto-${o.id}` === plantilla);
  if (!esImagen && !(PLANTILLAS_3D as readonly string[]).includes(plantilla)) return new Response("No", { status: 404 });
  try {
    const datos = await fs.readFile(path.join(RAIZ_REPO, "py", "blender", "previas", `${plantilla}.${esImagen ? "jpg" : "mp4"}`));
    return new Response(new Uint8Array(datos), { headers: { "content-type": esImagen ? "image/jpeg" : "video/mp4", "cache-control": "public, max-age=86400", "content-length": String(datos.length) } });
  } catch {
    return new Response("Sin muestra", { status: 404 });
  }
}
