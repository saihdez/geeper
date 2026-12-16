import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { exigirEstaPc } from "@/lib/solo-pc";
import { complementos, olvidarComplementos } from "@/lib/shady/complementos";
import { conLimpieza, deshacerLimpieza, limpiarSkills } from "@/lib/shady/limpiar";

export const dynamic = "force-dynamic";

const Pedido = z.object({ accion: z.enum(["limpiar", "deshacer"]) });

/**
 * Limpiar: mueve a un respaldo las skills que sobran según «Se repiten» (las decide el servidor, no el
 * navegador). Deshacer: devuelve la última limpieza. Sólo desde esta PC: mueve carpetas de la casa.
 */
export async function POST(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    const { accion } = Pedido.parse(await req.json());
    if (accion === "limpiar") {
      const sobran = (await complementos()).parecidas.flatMap((g) => g.sobran);
      limpiarSkills(sobran);
    } else deshacerLimpieza();
    olvidarComplementos();
    return json(conLimpieza(await complementos()));
  });
}
