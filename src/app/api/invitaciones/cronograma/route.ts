import { z } from "zod";
import { MODELO_GANCHOS } from "@/servicios/ganchos";
import { json, manejar } from "@/lib/http";
import { cronogramaDeIa, CronogramaIa, cronogramaDeTexto, cronogramaPulido, cronogramaSugerido, normalizarCronograma, promptCronograma, type PedidoCronograma } from "@/lib/invitaciones/cronograma";
import { Momento, Tipo } from "@/lib/invitaciones/esquema";
import { ErrorLlm, pedirJson } from "@/servicios/llm-local";

export const dynamic = "force-dynamic";

/**
 * Cronograma con IA: «sugerir» arma uno típico del evento y «mejorar» pule el que hay sin cambiar sus horas.
 * Si la IA no puede, sale lo mismo con reglas (plantilla del tipo de evento u orden e íconos) y un aviso.
 */
export async function POST(req: Request) {
  return manejar(async () => {
    const d = z.object({
      modo: z.enum(["sugerir", "mejorar", "texto"]),
      texto: z.string().trim().max(6000).optional(),
      tipo: Tipo,
      hora: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).default("18:00"),
      duracionHoras: z.number().min(1).max(24).default(5),
      nombres: z.string().trim().max(80).default(""),
      lugar: z.string().trim().max(100).optional(),
      momentos: z.array(Momento.partial()).max(20).default([]),
      sinIa: z.boolean().default(false),
    }).parse(await req.json());
    const pedido: PedidoCronograma = { ...d, momentos: d.modo === "texto" ? cronogramaDeTexto(d.texto ?? "", d.hora) : normalizarCronograma(d.momentos, d.hora) };
    if (d.modo === "mejorar" && !pedido.momentos.length) throw new Error("Agrega al menos un momento con su hora y su título, o toca «Sugerir».");
    if (d.modo === "texto" && !pedido.momentos.length) throw new Error("No encontré horas en ese texto. Cada momento necesita su hora, por ejemplo «4:30 p.m. Cóctel de bienvenida».");
    const sinIa = () => (d.modo === "texto" ? pedido.momentos : d.modo === "sugerir" ? (pedido.momentos.length ? normalizarCronograma([...pedido.momentos, ...cronogramaSugerido(d.tipo, d.hora, d.duracionHoras).filter((s) => !pedido.momentos.some((m) => m.hora === s.hora))], d.hora) : cronogramaSugerido(d.tipo, d.hora, d.duracionHoras)) : cronogramaPulido(pedido));
    if (d.sinIa) return json({ cronograma: sinIa(), conIa: false });
    try {
      const r = await pedirJson(MODELO_GANCHOS, promptCronograma(pedido), CronogramaIa, { tarea: "cronograma de invitación", eleccion: "invitacion", temperatura: d.modo === "sugerir" ? 0.7 : 0.4, timeoutMs: 180_000 });
      const cronograma = cronogramaDeIa(r.datos, pedido);
      if (!cronograma.length) throw new Error("La IA no devolvió momentos.");
      return json({ cronograma, conIa: true, nota: r.datos.nota?.trim().slice(0, 300) || undefined });
    } catch (e) {
      const motivo = e instanceof ErrorLlm ? e.message : "La IA no respondió bien.";
      console.warn(`[cronograma de invitación] sin IA: ${e instanceof Error ? e.message : e}`);
      return json({
        cronograma: sinIa(),
        conIa: false,
        aviso: `${motivo.replace(/\s*$/, "")} ${d.modo === "sugerir" ? "Te dejé un cronograma típico de este evento" : d.modo === "texto" ? "Lo pasé tal cual con sus horas; quita a mano las notas que no son para los invitados" : "Lo ordené y le puse íconos"}; puedes probar con la IA otra vez más tarde.`,
      });
    }
  });
}
