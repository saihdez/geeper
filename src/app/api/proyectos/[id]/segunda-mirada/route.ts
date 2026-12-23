import { db } from "@/lib/db";
import { json, manejar } from "@/lib/http";
import { obtenerPlantilla } from "@/lib/plantillas";
import { versionDeProyecto } from "@/lib/render";
import { loQueSeVe, segundaMirada } from "@/servicios/segunda-mirada";

export const dynamic = "force-dynamic";

/** «Segunda mirada» (segunda-mirada.ts): sólo cuando la persona la pide; no cambia nada del proyecto. */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const fila = await db.proyecto.findUniqueOrThrow({ where: { id } });
    if (fila.versionActual < 1) throw new Error("El proyecto todavía no tiene contenido");
    const { p } = await versionDeProyecto(id);
    const plantilla = await obtenerPlantilla(p.plantilla);
    return json(await segundaMirada(loQueSeVe(p, plantilla.datos)));
  });
}
