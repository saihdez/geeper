import { z } from "zod";
import { contextoDeVideo } from "@/lib/contexto-pedido";
import { negocioDeEstilo } from "@/lib/estilo-negocio";
import { json, manejar } from "@/lib/http";
import { PARA_QUE } from "@/lib/memoria";
import { contextoNegocio, negocioDeMarca } from "@/lib/memoria-disco";

export const dynamic = "force-dynamic";

/** Para la línea «Uso los datos de …»: el nombre del negocio, sólo si hay algo suyo que sumar. */
export async function GET(req: Request) {
  return manejar(async () => {
    const q = new URL(req.url).searchParams;
    const para = z.enum(PARA_QUE).parse(q.get("para"));
    const proyecto = q.get("proyecto");
    const marca = q.get("marca");
    const contexto = proyecto
      ? (await contextoDeVideo(proyecto, para)).contexto
      : contextoNegocio(marca === null ? await negocioDeEstilo(q.get("plantilla")) : negocioDeMarca(marca), para);
    return json({ nombre: contexto?.nombre ?? null });
  });
}
