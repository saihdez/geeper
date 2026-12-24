import { db } from "@/lib/db";
import { encolar } from "@/lib/cola";
import { json, manejar } from "@/lib/http";
import { PedidoEspia } from "@/lib/anuncios/espia";
import { espiaNueva, guardarEspia, leerEspia } from "@/servicios/anuncios/espia-trabajo";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const TERMINADOS = new Set(["fallido", "cancelado", "interrumpido"]);

/** El último trabajo de la campaña (cualquiera de los dos pasos); con `busqueda`, sólo de esa búsqueda. */
async function trabajoDe(campanaId: string, busqueda?: string) {
  const ts = await db.trabajo.findMany({
    where: { tipo: { in: ["anuncios.espiar", "anuncios.plantillas", "anuncios.huecos"] } },
    orderBy: { creado: "desc" },
    take: 30,
    select: { id: true, tipo: true, estado: true, etapa: true, progreso: true, error: true, payload: true },
  });
  const t = ts.find((x) => {
    const p = x.payload as { campanaId?: string; busqueda?: string } | null;
    return p?.campanaId === campanaId && (busqueda === undefined || p.busqueda === busqueda);
  });
  return t ? { id: t.id, tipo: t.tipo, estado: t.estado, etapa: t.etapa, progreso: t.progreso, error: t.error } : null;
}

/** Lo encontrado y en qué va la búsqueda. */
export async function GET(_req: Request, ctx: Ctx) {
  return manejar(async () => {
    const { id } = await ctx.params;
    let espia = await leerEspia(id);
    const trabajo = espia ? await trabajoDe(id, espia.busqueda) : null;
    // Un trabajo cortado (reinicio, cancelado) no alcanzó a escribir el fallo: no dejar la página esperando.
    if (espia && espia.estado !== "listo" && espia.estado !== "fallo" && trabajo && TERMINADOS.has(trabajo.estado)) {
      espia = { ...espia, estado: "fallo", error: trabajo.estado === "fallido" ? (trabajo.error ?? "La búsqueda falló.") : "La búsqueda se cortó: puedes relanzarla desde Trabajos o pedirla otra vez." };
    }
    return json({ espia, trabajo });
  });
}

/** Encola una búsqueda nueva (reemplaza la anterior de esta campaña). */
export async function POST(req: Request, ctx: Ctx) {
  return manejar(async () => {
    const { id } = await ctx.params;
    await db.campana.findUniqueOrThrow({ where: { id } });
    const pedido = PedidoEspia.parse(await req.json());
    const previo = await trabajoDe(id);
    if (previo && ["pendiente", "corriendo", "pausado"].includes(previo.estado)) throw new Error("Ya estoy buscando para esta campaña: espera a que termine o cancélalo en Trabajos.");
    const nueva = espiaNueva(pedido, null); // valida las entradas antes de encolar
    await guardarEspia(id, nueva);
    const t = await encolar(null, "anuncios.espiar", { campanaId: id, busqueda: nueva.busqueda, cadena: ["anuncios.plantillas"] });
    await guardarEspia(id, { ...nueva, trabajo: t.id });
    return json({ trabajo: t.id }, 201);
  });
}
