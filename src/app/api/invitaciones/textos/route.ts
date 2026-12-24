import { z } from "zod";
import { MODELO_GANCHOS } from "@/servicios/ganchos";
import { json, manejar } from "@/lib/http";
import { Tipo } from "@/lib/invitaciones/esquema";
import { promptTextos, TextosIa, textosDeIa, textosPulidos, type PedidoTextos } from "@/lib/invitaciones/textos-ia";
import { ErrorLlm, pedirJson } from "@/servicios/llm-local";

export const dynamic = "force-dynamic";

/** Mejora con IA vestimenta, colores a evitar, regalos y hashtag. Si la IA no puede, los limpia con reglas. */
export async function POST(req: Request) {
  return manejar(async () => {
    const d = z.object({
      tipo: Tipo,
      nombres: z.string().trim().max(80).default(""),
      fecha: z.string().max(10).default(""),
      idea: z.string().trim().max(300).optional(),
      textos: z.object({ dressEstilo: z.string().max(60), evitar: z.string().max(200), regalos: z.string().max(400), hashtag: z.string().max(60) }).partial(),
      sinIa: z.boolean().default(false),
    }).parse(await req.json());
    const pedido: PedidoTextos = d;
    if (d.sinIa) return json({ textos: textosPulidos(pedido), conIa: false });
    try {
      const r = await pedirJson(MODELO_GANCHOS, promptTextos(pedido), TextosIa, { tarea: "textos de invitación", eleccion: "invitacion", temperatura: 0.5, timeoutMs: 120_000 });
      return json({ textos: textosDeIa(r.datos, pedido), conIa: true, nota: r.datos.nota?.trim().slice(0, 300) || undefined });
    } catch (e) {
      const motivo = e instanceof ErrorLlm ? e.message : "La IA no respondió bien.";
      console.warn(`[textos de invitación] sin IA: ${e instanceof Error ? e.message : e}`);
      return json({ textos: textosPulidos(pedido), conIa: false, aviso: `${motivo.replace(/\s*$/, "")} Los dejé limpios y te sugerí un hashtag; prueba con la IA más tarde.` });
    }
  });
}
