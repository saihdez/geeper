import { z } from "zod";
import { json, manejar } from "@/lib/http";
import { exigirEstaPc } from "@/lib/solo-pc";
import { aQuitar } from "@/servicios/shady/catalogo";
import { complementos, olvidarComplementos } from "@/servicios/shady/complementos";
import { conLimpieza, deshacerLimpieza, limpiarSkills } from "@/servicios/shady/limpiar";
import { cambiarReposo, IDS_PAQUETE, resumenReposo } from "@/servicios/shady/reposo";

export const dynamic = "force-dynamic";

const Pedido = z.union([
  z.object({ accion: z.enum(["limpiar", "consolidar", "deshacer"]) }),
  z.object({ accion: z.enum(["reposar", "despertar"]), paquetes: z.array(z.enum(IDS_PAQUETE)).min(1) }),
]);

/**
 * Limpiar: mueve a un respaldo las repetidas claras de «Se repiten». Consolidar: deja sólo la mejor de cada
 * grupo. Qué se quita lo decide el servidor, no el navegador. Deshacer: devuelve la última limpieza.
 * Reposar y despertar: qué paquetes van sólo con su nombre (reposo.ts).
 * Sólo desde esta PC: mueve carpetas de la casa y cambia los ajustes de Claude Code.
 */
export async function POST(req: Request) {
  return manejar(async () => {
    exigirEstaPc(req);
    const pedido = Pedido.parse(await req.json());
    if ("paquetes" in pedido) cambiarReposo(pedido.paquetes, pedido.accion === "reposar");
    else if (pedido.accion === "deshacer") deshacerLimpieza();
    else limpiarSkills(aQuitar((await complementos()).parecidas, pedido.accion));
    olvidarComplementos();
    return json({ ...conLimpieza(await complementos()), reposo: resumenReposo() });
  });
}
