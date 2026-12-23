import { z } from "zod";
import { leerFichaEnCache } from "@/lib/consola-dimerso/contenido-cliente";
import { vinculosDesdeLaBase } from "@/lib/consola-dimerso/producto";
import { preguntarModeloLocal } from "@/servicios/ganchos";
import { json, manejar } from "@/lib/http";
import { escenasEnLinea } from "@/lib/linea";
import { armarMensajes, promptMensajes } from "@/servicios/mensajes-clientes-ia";
import { perfilGenerico } from "@/lib/perfil";
import { contextoDeVideo } from "@/lib/contexto-pedido";
import { sinLoQueNoDice } from "@/lib/memoria";
import { textoADecir } from "@/lib/regenerar";
import { versionDeProyecto } from "@/lib/render";
import { enlaceUsable } from "@/lib/texto-redes";

export const dynamic = "force-dynamic";

/** «Avisa a tus clientes»: sólo escribe los textos; no envía ni guarda nada. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const { usarDatos } = z.object({ usarDatos: z.boolean().default(true) }).parse(await req.json().catch(() => ({})));
    const { p } = await versionDeProyecto(id);
    const guion = escenasEnLinea(p).map((x) => textoADecir(x.escena)).join(" ").replace(/\s+/g, " ").trim();
    if (!guion) throw new Error("El video no tiene palabras de las que partir: escribe los mensajes a mano.");
    const producto = (await vinculosDesdeLaBase().catch(() => null))?.get(id)?.producto ?? null;
    const { negocio: perfil, contexto } = await contextoDeVideo(id, "mensajes");
    const datos = {
      guion,
      // El nombre del perfil de «Saltar por ahora» es de relleno: no se firma con él.
      negocio: perfil && perfil.nombre !== perfilGenerico().nombre ? perfil.nombre : undefined,
      enlace: enlaceUsable(perfil?.enlace),
      ficha: await leerFichaEnCache(producto),
      contexto: usarDatos ? contexto : null,
    };
    const { resultado: mensajes, aviso } = await sinLoQueNoDice(
      datos.contexto?.nunca ?? [],
      async () => armarMensajes(await preguntarModeloLocal(promptMensajes(datos), "mensajes para tus clientes", "escríbelos a mano"), datos),
      (m) => m.map((x) => `${x.asunto} ${x.correo} ${x.whatsapp}`).join(" "),
    );
    return json({ mensajes, aviso });
  });
}
