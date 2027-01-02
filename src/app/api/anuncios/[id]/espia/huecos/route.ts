import { conTexto, MINIMO_PARA_HUECOS } from "@/lib/anuncios/espia";
import { leerEspia } from "@/servicios/anuncios/espia-trabajo";
import { encolar } from "@/lib/cola";
import { db } from "@/lib/db";
import { json, manejar } from "@/lib/http";

export const dynamic = "force-dynamic";

/** «Lo que nadie está contando»: encola la lectura sobre lo ya encontrado (fila de la tarjeta). */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const { id } = await ctx.params;
    await db.campana.findUniqueOrThrow({ where: { id } });
    const e = await leerEspia(id);
    if (e?.estado !== "listo") throw new Error("Primero busca qué le funciona a otros y espera a que termine.");
    if (conTexto(e.videos).length < MINIMO_PARA_HUECOS) throw new Error(`Hacen falta al menos ${MINIMO_PARA_HUECOS} videos de los que se sepa cómo empiezan.`);
    const activos = await db.trabajo.findMany({ where: { tipo: "anuncios.huecos", estado: { in: ["pendiente", "corriendo", "pausado"] } }, select: { payload: true } });
    if (activos.some((t) => (t.payload as { campanaId?: string } | null)?.campanaId === id)) throw new Error("Ya lo estoy mirando: espera a que termine o cancélalo en Trabajos.");
    const t = await encolar(null, "anuncios.huecos", { campanaId: id, busqueda: e.busqueda });
    return json({ trabajo: t.id }, 201);
  });
}
