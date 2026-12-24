import { leerMedio } from "@/servicios/artcraft-motor/medios";
import { z } from "zod";
import { conNegocio } from "@/lib/pertenencia";
import { cancelarTrabajo } from "@/servicios/artcraft-motor/trabajos";
import { HERRAMIENTAS_IMAGEN, listoParaImagenes, PedidoEstudio, pedirAlEstudio, trabajosDe } from "@/servicios/estudio-imagenes";
import { json, manejar } from "@/lib/http";

export const dynamic = "force-dynamic";

/** Lo que está listo y los trabajos recientes de una herramienta (`?herramienta=`, ver HERRAMIENTAS_IMAGEN). */
export async function GET(req: Request) {
  return manejar(async () => {
    const herramienta = z.enum(HERRAMIENTAS_IMAGEN).parse(new URL(req.url).searchParams.get("herramienta"));
    const params = new URL(req.url).searchParams;
    if (herramienta === "tablero" && params.has("estadoImagenes")) {
      const id = params.get("estadoImagenes");
      const trabajos = await trabajosDe("tablero", id ? 400 : 1);
      const trabajo = id ? trabajos.find(t => t.id === id) : trabajos[0];
      if (!trabajo) return json({ estado: "sinRegistro", cantidad: 0, progreso: 0 });
      const medios = await Promise.all(trabajo.medios.map(token => leerMedio(token)));
      const cantidad = medios.filter(m => m?.clase === "image" && !m.quitado).length;
      return json({ estado: trabajo.estado, cantidad, progreso: trabajo.progreso });
    }
    const [listo, trabajos] = await Promise.all([listoParaImagenes(), trabajosDe(herramienta)]);
    return json({ listo, trabajos: conNegocio(trabajos, (t) => `trabajo:${t.id}`) });
  });
}

/** Encola quitar o cambiar el fondo, una foto a 3D, un ángulo nuevo o una imagen desde el tablero. */
export async function POST(req: Request) {
  return manejar(async () => {
    const trabajo = await pedirAlEstudio(PedidoEstudio.parse(await req.json()));
    return json({ trabajo }, 202);
  });
}

/** Cancela uno que todavía no terminó (sólo trabajos de este motor). */
export async function DELETE(req: Request) {
  return manejar(async () => {
    const id = new URL(req.url).searchParams.get("trabajo");
    if (!id) throw new Error("Falta cuál cancelar.");
    await cancelarTrabajo(id);
    return json({ ok: true });
  });
}
