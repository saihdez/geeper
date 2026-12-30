import { MODELO_GANCHOS } from "@/servicios/ganchos";
import { json, manejar } from "@/lib/http";
import { pedirJson } from "@/servicios/llm-local";
import { PedidoIa, promptIa, RespuestaIa, revisarCambios, SISTEMA_IA } from "@/lib/webs/disenador-ia";
import { estilosNombrados } from "@/lib/webs/estilos-nombrados";
import { recursosIa } from "@/servicios/webs/disco";

export const dynamic = "force-dynamic";

/**
 * «Pídeselo a la IA» del diseñador de webs. Sólo cuando la persona lo pide: la IA local (o el modelo que
 * eligió para «Diseñar tu web») propone cambios y aquí se revisan uno por uno antes de mandarlos al editor,
 * que es quien los aplica (y los deshace).
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const pedido = PedidoIa.parse(await req.json());
    const { web, recursos } = await recursosIa(id);
    // «Bento + glassmorphism» y nada más: se sabe qué hacer sin prender la IA.
    if (estilosNombrados(pedido.pedido)?.soloEso) {
      // Una copia fiel trae su propio diseño: el estilo no la cambia, y decir «listo» sería mentira.
      if (web.origen?.propia) return json({ respuesta: "Esta web es una copia de la tuya y conserva su propio diseño, así que los estilos no la cambian. Puedes pedirme cambios en una parte, o crear una web nueva y ponerle ese estilo.", cambios: [], descartados: 0, modelo: null });
      const directo = revisarCambios({ respuesta: "", cambios: [] }, pedido, recursos);
      if (directo.cambios.length) return json({ respuesta: "Listo: así se ve con ese estilo.", ...directo, modelo: null });
    }
    const r = await pedirJson(MODELO_GANCHOS, promptIa(web, pedido, recursos), RespuestaIa, {
      tarea: "webs: diseñar con la IA",
      sistema: SISTEMA_IA,
      eleccion: "webs",
      temperatura: 0.3,
      timeoutMs: 240_000,
      signal: req.signal,
    });
    const { cambios, descartados } = revisarCambios(r.datos, pedido, recursos);
    return json({ respuesta: r.datos.respuesta, cambios, descartados, modelo: r.modelo });
  });
}
