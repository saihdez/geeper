import { db } from "@/lib/db";
import { json, manejar } from "@/lib/http";
import { obtenerPlantilla } from "@/lib/plantillas";
import { versionDeProyecto } from "@/lib/render";
import { dirProyecto } from "@/lib/rutas";
import { imagenesDelVideo, loQueSeVe, modeloMira, segundaMirada } from "@/servicios/segunda-mirada";

export const dynamic = "force-dynamic";

/** «Segunda mirada» (segunda-mirada.ts): sólo cuando la persona la pide; no cambia nada del proyecto. */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const fila = await db.proyecto.findUniqueOrThrow({ where: { id } });
    if (fila.versionActual < 1) throw new Error("El proyecto todavía no tiene contenido");
    const { p } = await versionDeProyecto(id);
    const plantilla = await obtenerPlantilla(p.plantilla);
    const visto = loQueSeVe(p, plantilla.datos);
    // Las imágenes de una versión anterior no son las de este video.
    const render = await db.render.findFirst({ where: { proyectoId: id, versionNumero: fila.versionActual }, orderBy: { creado: "desc" }, select: { informeQc: true } });
    const mira = await modeloMira();
    const imagenes = render && mira ? await imagenesDelVideo(dirProyecto(fila.slug), render.informeQc) : [];
    return json({ ...(await segundaMirada(visto, imagenes)), falta: !mira ? "modelo" : imagenes.length ? null : "video" });
  });
}
