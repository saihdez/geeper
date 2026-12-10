import { leerFichaEnCache } from "@/lib/consola-dimerso/contenido-cliente";
import { vinculosDesdeLaBase } from "@/lib/consola-dimerso/producto";
import { preguntarModeloLocal } from "@/lib/ganchos";
import { json, manejar } from "@/lib/http";
import { escenasEnLinea } from "@/lib/linea";
import { armarMensajes, promptMensajes } from "@/lib/mensajes-clientes-ia";
import { perfilGenerico } from "@/lib/perfil";
import { leerPerfil } from "@/lib/perfil-disco";
import { textoADecir } from "@/lib/regenerar";
import { versionDeProyecto } from "@/lib/render";
import { enlaceUsable } from "@/lib/texto-redes";

export const dynamic = "force-dynamic";

/** «Avisa a tus clientes»: sólo escribe los textos; no envía ni guarda nada. */
export async function POST(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const { p } = await versionDeProyecto(id);
    const guion = escenasEnLinea(p).map((x) => textoADecir(x.escena)).join(" ").replace(/\s+/g, " ").trim();
    if (!guion) throw new Error("El video no tiene palabras de las que partir: escribe los mensajes a mano.");
    const producto = (await vinculosDesdeLaBase().catch(() => null))?.get(id)?.producto ?? null;
    const perfil = leerPerfil();
    const datos = {
      guion,
      // El nombre del perfil de «Saltar por ahora» es de relleno: no se firma con él.
      negocio: perfil && perfil.nombre !== perfilGenerico().nombre ? perfil.nombre : undefined,
      enlace: enlaceUsable(perfil?.enlace),
      ficha: await leerFichaEnCache(producto),
    };
    const crudo = await preguntarModeloLocal(promptMensajes(datos), "mensajes para tus clientes", "escríbelos a mano");
    return json({ mensajes: armarMensajes(crudo, datos) });
  });
}
