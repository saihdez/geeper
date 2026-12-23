import { MODELO_GANCHOS } from "@/servicios/ganchos";
import { json, manejar } from "@/lib/http";
import { pedirJson } from "@/servicios/llm-local";
import { PedidoIa, promptIa, RespuestaIa, revisarCambios, SISTEMA_IA } from "@/lib/webs/disenador-ia";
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
