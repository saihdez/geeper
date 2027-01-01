import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { leerPaquete } from "@/lib/paquete-negocios";
import { exportarNegocios, importarNegocios, vistaDeImportar } from "@/servicios/negocios/paquete";

export const dynamic = "force-dynamic";

/** Exportar: `?negocio=<id>` lleva ese con su familia; sin él, todos. */
export async function GET(req: Request) {
  return manejar(async () => json(await exportarNegocios(new URL(req.url).searchParams.get("negocio") ?? undefined)));
}

const Pedido = z.object({ paquete: z.unknown(), /** false: sólo dice qué cambiaría. */ aplicar: z.boolean() });

export async function POST(req: Request) {
  return manejar(async () => {
    const d = Pedido.parse(await req.json());
    const paquete = leerPaquete(d.paquete);
    return json(d.aplicar ? await importarNegocios(paquete) : vistaDeImportar(paquete));
  });
}
