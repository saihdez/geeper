import { z } from "zod";
import { leerFichaEnCache } from "@/lib/consola-dimerso/contenido-cliente";
import { vinculosDesdeLaBase } from "@/lib/consola-dimerso/producto";
import { db } from "@/lib/db";
import { preguntarModeloLocal } from "@/servicios/ganchos";
import { json, manejar } from "@/lib/http";
import { duracionEscenas, escenasEnLinea } from "@/lib/linea";
import { textoADecir } from "@/lib/regenerar";
import { versionDeProyecto } from "@/lib/render";
import { capitulos, textoCapitulos } from "@/lib/capitulos";
import { contextoDeVideo } from "@/lib/contexto-pedido";
import { sinLoQueNoDice } from "@/lib/memoria";
import { enlaceUsable } from "@/lib/texto-redes";
import { armarLinkedIn, promptLinkedIn } from "@/servicios/texto-linkedin";
import { armarSugerencia, promptPublicacion } from "@/servicios/texto-publicacion";

export const dynamic = "force-dynamic";

/** Crédito del creador si el proyecto es un clip (`origen.clip.credito`). */
function creditoDe(origen: Record<string, unknown>): string | undefined {
  const c = (origen.clip as { credito?: unknown } | undefined)?.credito;
  return typeof c === "string" && c.trim() ? c.trim() : undefined;
}

/** «Sugerir título y descripción» del panel Publicar: modelo local, la persona revisa antes de publicar. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const { red, usarDatos } = z.object({ red: z.enum(["youtube", "tiktok", "instagram", "linkedin"]), usarDatos: z.boolean().default(true) }).parse(await req.json());
    const fila = await db.proyecto.findUniqueOrThrow({ where: { id } });
    if (fila.versionActual < 1) throw new Error("El proyecto todavía no tiene contenido");
    const { p } = await versionDeProyecto(id);
    const guion = escenasEnLinea(p).map((x) => textoADecir(x.escena)).join(" ").replace(/\s+/g, " ").trim();
    if (!guion) throw new Error("El video no tiene palabras para resumir: escribe el título a mano.");
    // Si el video es de una campaña de un producto de Dimerso con lo real ya traído, no se sale de eso.
    const producto = (await vinculosDesdeLaBase().catch(() => null))?.get(id)?.producto ?? null;
    const ficha = await leerFichaEnCache(producto);
    // Ciudad, enlace y datos salen del negocio del video, no del que esté en uso.
    const { negocio, contexto } = await contextoDeVideo(id, "publicacion");
    const datos = {
      guion, nombre: p.nombre, duracion: duracionEscenas(p), credito: creditoDe(p.origen), ficha,
      contexto: usarDatos ? contexto : null, ciudad: negocio?.ciudad, enlace: enlaceUsable(negocio?.enlace), capitulos: textoCapitulos(capitulos(p)),
    };
    if (red === "linkedin") {
      const { resultado, aviso } = await sinLoQueNoDice(
        datos.contexto?.nunca ?? [],
        async () => armarLinkedIn(await preguntarModeloLocal(promptLinkedIn(datos), "escribir el texto para LinkedIn", "escríbelo a mano"), datos),
        (s) => [...s.ganchos, s.cuerpo].join(" "),
      );
      return json({ ...resultado, aviso });
    }
    const paraRed = { ...datos, red };
    const { resultado, aviso } = await sinLoQueNoDice(
      datos.contexto?.nunca ?? [],
      async () => armarSugerencia(await preguntarModeloLocal(promptPublicacion(paraRed), "sugerir texto de publicación", "escríbelo a mano"), paraRed),
      (s) => `${s.titulo} ${s.descripcion}`,
    );
    return json({ ...resultado, aviso });
  });
}
