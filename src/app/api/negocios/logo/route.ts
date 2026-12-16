import path from "node:path";
import { json, manejar } from "@/lib/http";
import { guardarImagenSubida } from "@/lib/imagen-subida";
import { paletaDeArchivo } from "@/lib/paleta";
import { dirDatos } from "@/lib/rutas";

export const dynamic = "force-dynamic";

/** Guarda el logo que sube la persona y propone sus colores. No cambia el negocio: eso lo hace la pantalla. */
export async function POST(req: Request) {
  return manejar(async () => {
    const form = await req.formData();
    const { abs, avisos } = await guardarImagenSubida(form.get("archivo"), path.join(dirDatos(), "marcas-web"), "logo");
    // Sin colores que proponer (imagen toda transparente o ffmpeg sin librsvg), el logo igual queda.
    const roles = await paletaDeArchivo(abs).then((p) => p.roles, () => null);
    return json({ ruta: path.relative(dirDatos(), abs), roles, avisos });
  });
}
