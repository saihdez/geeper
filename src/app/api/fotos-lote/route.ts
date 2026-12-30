import { json, jsonError, manejar } from "@/lib/http";
import { PedidoLote } from "@/lib/fotos-lote";
import { pedirLote, zipLote } from "@/servicios/fotos-lote";

export const dynamic = "force-dynamic";

/** Encola el arreglo de varias fotos (con el procesador). */
export async function POST(req: Request) {
  return manejar(async () => json({ trabajo: await pedirLote(PedidoLote.parse(await req.json())) }, 202));
}

/** Todas las de un pedido (`?trabajo=`), en un .zip. */
export async function GET(req: Request) {
  return manejar(async () => {
    const zip = await zipLote(new URL(req.url).searchParams.get("trabajo") ?? "");
    if (!zip) return jsonError("Esas fotos ya no están.", 404);
    return new Response(new Uint8Array(zip), { headers: { "content-type": "application/zip", "content-disposition": 'attachment; filename="fotos.zip"' } });
  });
}
