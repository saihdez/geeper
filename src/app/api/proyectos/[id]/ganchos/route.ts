import { leerFichaEnCache } from "@/lib/consola-dimerso/contenido-cliente";
import { vinculosDesdeLaBase } from "@/lib/consola-dimerso/producto";
import { z } from "zod";
import { contextoDeVideo } from "@/lib/contexto-pedido";
import { db } from "@/lib/db";
import { aprendizajeDesdeLaBase } from "@/lib/estadisticas/vista";
import { sugerirGanchos } from "@/servicios/ganchos";
import { json, manejar } from "@/lib/http";
import { escenasEnLinea } from "@/lib/linea";
import { textoADecir } from "@/lib/regenerar";
import { versionDeProyecto } from "@/lib/render";

export const dynamic = "force-dynamic";

/**
 * «Sugiéreme 3» del asistente: ganchos para los primeros segundos, a partir de lo que dice el video.
 * Usa la IA local (toma el candado de la tarjeta de video sin esperar: si está ocupada, lo dice). Sólo
 * cuando la persona lo pide; ella elige uno o escribe el suyo.
 *
 * Si el video es de un producto de Dimerso (por su campaña o por lo que se eligió al publicarlo) y ya
 * hay videos de ese producto con cifras, el pedido lleva los que mejor y peor funcionaron. Si además
 * ya se trajo lo real de ese producto, lleva sus hechos y lo que no hace, con la regla de no inventar.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const { usarDatos } = z.object({ usarDatos: z.boolean().default(true) }).parse(await req.json().catch(() => ({})));
    const fila = await db.proyecto.findUniqueOrThrow({ where: { id } });
    if (fila.versionActual < 1) throw new Error("El proyecto todavía no tiene contenido");
    const { p } = await versionDeProyecto(id);
    const texto = escenasEnLinea(p).map((x) => textoADecir(x.escena)).join(" ").replace(/\s+/g, " ").trim();
    const canal = (p.origen.clip as { canal?: unknown } | undefined)?.canal;
    const producto = await productoDelProyecto(id).catch(() => null);
    const aprendizaje = await aprendizajeDesdeLaBase({ producto }).catch(() => null);
    // Lo real del producto (si ya se trajo en su campaña): los ganchos no afirman nada fuera de eso.
    const ficha = await leerFichaEnCache(producto);
    const s = await sugerirGanchos({ texto, canal: typeof canal === "string" ? canal : null, idioma: p.voz.idioma, react: false, aprendizaje, ficha, contexto: usarDatos ? (await contextoDeVideo(id, "ganchos")).contexto : null });
    if (!s.ganchos.length) throw new Error("La IA no dio ganchos que cumplan las reglas: prueba otra vez o escribe el tuyo.");
    return json({ ganchos: s.ganchos, basadoEn: aprendizaje?.basadoEn ?? 0, aviso: s.aviso });
  });
}

/** El producto de Dimerso del proyecto: el de su campaña o, si no, el último elegido al publicarlo. */
async function productoDelProyecto(id: string): Promise<string | null> {
  const deCampana = (await vinculosDesdeLaBase()).get(id)?.producto;
  if (deCampana) return deCampana;
  const pub = await db.publicacion.findFirst({ where: { proyectoId: id, productoDimerso: { not: null } }, orderBy: { creado: "desc" }, select: { productoDimerso: true } });
  return pub?.productoDimerso ?? null;
}
