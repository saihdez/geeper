import { guardarEncima } from "@/lib/almacen";
import { db } from "@/lib/db";
import { aplicarEdicion, Edicion } from "@/lib/ediciones";
import { json, manejar } from "@/lib/http";
class SinCambios extends Error {}
class OtraVersion extends Error {}

const NOTAS: Record<Edicion["tipo"], string> = {
  corregirSubtitulo: "Subtítulo corregido",
  quitarCorreccion: "Corrección quitada",
  quitarEscena: "Escena quitada",
  moverEscena: "Escenas reordenadas",
  cambiarFormato: "Formato cambiado",
  cambiarPlantilla: "Plantilla cambiada",
  cambiarMostrar: "«Mostrar» cambiado",
  ajusteVisual: "Encuadre cambiado",
  renombrar: "Renombrado",
  cambiarVoz: "Voz cambiada",
  recortarPalabras: "Palabras recortadas",
  restaurarPalabras: "Palabras restauradas",
  confirmarPalabras: "Palabras revisadas: suenan bien",
  quitarSilencios: "Silencios largos acortados",
  quitarMuletillas: "Muletillas quitadas",
  quitarRecortes: "Recortes deshechos",
  efectosVisual: "Efectos del plano cambiados",
  agregarTexto: "Texto agregado",
  editarTexto: "Texto editado",
  quitarTexto: "Texto quitado",
  agregarClipLibre: "Superposición o efecto agregado",
  quitarClipLibre: "Superposición o efecto quitado",
  editarClipLibre: "Superposición ajustada",
  estiloVideo: "Estilo del video cambiado",
  cambiarDestino: "Destino cambiado",
  cambiarCta: "Botón final cambiado",
  fijarMusica: "Música alineada",
  fijarSonidoMusica: "Sonido de la música cambiado",
  agregarPlano: "Plano de lanzamiento agregado",
  quitarPlano: "Plano de lanzamiento quitado",
  agregarAnimado: "Efecto animado agregado",
  quitarAnimado: "Efecto animado quitado",
  fijarRitmo: "Imagen al ritmo cambiada",
  fijarOnda: "Onda de la voz cambiada",
};

/** Aplica una o varias ediciones (sólo geeper.json, sin GPU) y guarda una Version nueva. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const cuerpo = (await req.json()) as { ediciones?: unknown[]; version?: number; edicion?: unknown };
    const lista = (cuerpo.ediciones ?? [cuerpo.edicion]).map((e) => Edicion.parse(e));
    if (!lista.length) throw new Error("Sin ediciones");
    if (lista.some((e) => e.tipo === "cambiarPlantilla")) {
      const slug = lista.find((e) => e.tipo === "cambiarPlantilla")!;
      if (slug.tipo === "cambiarPlantilla" && !(await db.plantilla.findUnique({ where: { slug: slug.plantilla } }))) throw new Error("No existe esa plantilla");
    }
    const nota = [...new Set(lista.map((e) => NOTAS[e.tipo]))].join(", ");
    try {
      const numero = await guardarEncima(id, nota, (actual, version) => {
        if (cuerpo.version !== undefined && cuerpo.version !== version) throw new OtraVersion();
        const antes = JSON.stringify(actual);
        let p = actual;
        for (const e of lista) p = aplicarEdicion(p, e);
        if (JSON.stringify(p) === antes) throw new SinCambios();
        return p;
      });
      return json({ version: numero });
    } catch (e) {
      if (e instanceof SinCambios) return json({ sinCambios: true });
      if (e instanceof OtraVersion) return json({ error: "El video cambió en otra ventana. Revisa la última versión y vuelve a guardar." }, 409);
      throw e;
    }
  });
}
