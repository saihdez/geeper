import { limpiarRespuestaChat, PedidoChat, promptChat, RespuestaChatIa } from "@/lib/chat-asistente";
import { contextoPlataforma } from "@/lib/conocimiento";
import { MODELO_GANCHOS } from "@/servicios/ganchos";
import { json, manejar } from "@/lib/http";
import { pedirJson } from "@/servicios/llm-local";
import { pasosDeIa, textoManos } from "@/lib/manos";
import { catalogoManos } from "../manos-servidor";

export const dynamic = "force-dynamic";

/**
 * «Preguntarle a la IA» del chat del asistente. Sólo cuando la persona lo pulsa: toma la tarjeta gráfica
 * sin esperar (si está ocupada, lo dice) y la IA sólo puede devolver ids de las acciones que mandó la
 * página (src/lib/chat-asistente.ts).
 */
export async function POST(req: Request) {
  return manejar(async () => {
    const d = PedidoChat.parse(await req.json());
    // El mapa de toda la plataforma y lo que más encaja con el pedido (corto: la IA local tiene poco contexto).
    const contexto = contextoPlataforma({ pedido: d.mensaje, max: 7000 });
    // Lo que el asistente puede hacer por la persona (manos.ts): la IA sólo propone pasos; la persona los aprueba.
    const catalogo = await catalogoManos();
    const r = await pedirJson(MODELO_GANCHOS, promptChat(d, contexto, textoManos(catalogo)), RespuestaChatIa, { tarea: "asistente: chat", nube: "rapido", eleccion: "asistente", temperatura: 0.3, timeoutMs: 180_000 });
    return json({ ...limpiarRespuestaChat(r.datos, d.acciones.map((a) => a.id)), pasos: pasosDeIa(r.datos.plan, catalogo) });
  });
}
