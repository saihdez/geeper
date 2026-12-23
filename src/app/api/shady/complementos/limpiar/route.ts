import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { exigirEstaPc } from "@/lib/solo-pc";
import { aQuitar } from "@/servicios/shady/catalogo";
import { complementos, olvidarComplementos } from "@/servicios/shady/complementos";
import { conLimpieza, deshacerLimpieza, limpiarSkills } from "@/servicios/shady/limpiar";

export const dynamic = "force-dynamic";

const Pedido = z.object({ accion: z.enum(["limpiar", "consolidar", "deshacer"]) });

/**
 * Limpiar: mueve a un respaldo las repetidas claras de «Se repiten». Consolidar: deja sólo la mejor de cada
 * grupo. Qué se quita lo decide el servidor, no el navegador. Deshacer: devuelve la última limpieza.
 * Sólo desde esta PC: mueve carpetas de la casa.
 */
export async function POST(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    const { accion } = Pedido.parse(await req.json());
    if (accion === "deshacer") deshacerLimpieza();
    else limpiarSkills(aQuitar((await complementos()).parecidas, accion));
    olvidarComplementos();
    return json(conLimpieza(await complementos()));
  });
}
