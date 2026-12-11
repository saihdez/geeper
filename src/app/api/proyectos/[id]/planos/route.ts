import path from "node:path";
import { db } from "@/lib/db";
import { json, manejar } from "@/lib/http";
import { versionDeProyecto } from "@/lib/render";
import { dirDatos, dirProyecto } from "@/lib/rutas";

/** Los planos de lanzamiento puestos y las imágenes del video que se pueden usar en uno nuevo. */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const fila = await db.proyecto.findUniqueOrThrow({ where: { id } });
    const { p } = await versionDeProyecto(id);
    const dir = dirProyecto(fila.slug);
    const imagenes = Object.values(p.assets)
      .filter((a) => a.tipo === "imagen")
      .map((a) => ({ id: a.id, url: `/api/archivos/${path.relative(dirDatos(), path.join(dir, a.ruta)).split(path.sep).map(encodeURIComponent).join("/")}` }));
    return json({ planos: p.planos ?? [], imagenes });
  });
}
