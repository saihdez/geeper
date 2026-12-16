import { limpiarRespuestaChat, PedidoChat, promptChat, RespuestaChatIa } from "@/lib/chat-asistente";
import { guiaDe, programasPara } from "@/lib/craft-wiki";
import { MODELO_GANCHOS } from "@/lib/ganchos";
import { json, manejar } from "@/lib/http";
import { pedirJson } from "@/lib/llm-local";

export const dynamic = "force-dynamic";

/**
 * «Preguntarle a la IA» del chat del asistente. Sólo cuando la persona lo pulsa: toma la tarjeta gráfica
 * sin esperar (si está ocupada, lo dice) y la IA sólo puede devolver ids de las acciones que mandó la
 * página (src/lib/chat-asistente.ts).
 */
export async function POST(req: Request) {
  return manejar(async () => {
    const d = PedidoChat.parse(await req.json());
    // Lo que dice craft.wiki de los programas que encajan con el pedido (corto: la IA local tiene poco contexto).
    const guias = programasPara(d.mensaje, 2).map((p) => guiaDe(p.slug, { pedido: d.mensaje, max: 1800 })).filter(Boolean);
    const r = await pedirJson(MODELO_GANCHOS, promptChat(d, guias.join("\n\n") || undefined), RespuestaChatIa, { tarea: "asistente: chat", nube: "rapido", eleccion: "asistente", temperatura: 0.3, timeoutMs: 180_000 });
    return json(limpiarRespuestaChat(r.datos, d.acciones.map((a) => a.id)));
  });
}
