import { json, manejar } from "@/lib/http";
import { PedidoBusqueda, vistaLibre } from "@/lib/medios-libres";
import { buscarLibres, estadoOpenverse } from "@/servicios/medios-libres";

export const dynamic = "force-dynamic";

/** GET /api/medios-libres?q=…&tipo=imagen|audio&uso=musica|efecto&sinCredito=1&pagina=1 → fotos o sonidos libres de internet. */
export async function GET(req: Request) {
  return manejar(async () => {
    const s = new URL(req.url).searchParams;
    const p = PedidoBusqueda.parse({ q: s.get("q") ?? "", tipo: s.get("tipo") ?? undefined, uso: s.get("uso") ?? undefined, sinCredito: s.get("sinCredito") === "1", pagina: Number(s.get("pagina") ?? 1) });
    // Sin cuenta, Openverse deja 10 búsquedas al día: en fotos se guardan para cuando Wikimedia no trae nada.
    const { cuenta } = await estadoOpenverse();
    const r = await buscarLibres(p, { signal: req.signal, openverse: p.tipo === "imagen" && cuenta !== "lista" ? "si-falta" : "siempre" });
    return json({ busqueda: r.clave, buscado: r.buscado, fallo: r.fallo, medios: r.medios.map(vistaLibre), openverse: await estadoOpenverse() });
  });
}
