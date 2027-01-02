import { json, jsonError, manejar } from "@/lib/http";
import { listarCorridas } from "@/lib/workflows";
import { SECCIONES_RECETA, seccionReceta } from "@/lib/workflows-objetivos";
import { historialWorkflows } from "@/servicios/historial-workflows";

export const dynamic = "force-dynamic";

// El historial también funciona sin ComfyUI. Abrir una sección normal nunca
// debe instalar dependencias, arrancar Python ni descargar el catálogo.
export async function GET(req: Request) {
  return manejar(async () => {
    const nombre = new URL(req.url).searchParams.get("seccion");
    const seccion = SECCIONES_RECETA.find(s => s === nombre);
    if (!seccion) return jsonError("Sección desconocida", 400);
    const corridas = (await listarCorridas()).filter(c =>
      (c.seccion ?? seccionReceta({ id: c.workflow }, c.salidas)) === seccion);
    if (!corridas.length) return json({ corridas: [], trabajos: [] });
    return json(await historialWorkflows(corridas));
  });
}
