/**
 * Lo que la persona escribe en una receta, en inglés para el modelo (lo entienden mejor) y, si es corto y crea desde cero, con más detalle. Va antes de arrancar
 * ComfyUI, con la IA local. Si falla, la receta sigue con el texto como lo escribió.
 */
import { leerCatalogo, leerWorkflowJson, textosDeWorkflow } from "@/lib/comfyui";
import type { Contexto } from "@/lib/pasos";
import type { PedidoWorkflow } from "@/lib/workflows";
import { completaPedido, HABLADO, LETRA, NEGATIVO } from "@/lib/workflows-texto";
import { MODELO_DESCRIBIR } from "./efectos-sonido";
import { preguntarLlm } from "./traducir";

/** Texto que ya está en inglés: no hace falta despertar a la IA (función pura). */
export const pareceIngles = (t: string) => !/[áéíóúñü¿¡]/i.test(t) && /\b(the|and|with|of|is|are|in|on|an)\b/i.test(t) && !/\b(el|los|las|una|del|con|que|para|en)\b/i.test(t);

/** Un pedido de hasta estas palabras se completa con luz, encuadre y texturas: los modelos rinden mucho menos con pocas palabras. */
const CORTO = 25;

/** Lo que se dice o se canta va en el idioma de la persona, y una receta de texto contesta en el idioma del pedido. */
const enSuIdioma = (w: { id: string; categoria: string; titulo: string }) => w.categoria === "Texto con IA" || /tts|speech|voice|chatterbox|dialog/i.test(`${w.id} ${w.titulo}`);

export async function pedidoEnIngles(pedido: PedidoWorkflow, ctx: Contexto & { signal?: AbortSignal }, preguntar: typeof preguntarLlm = preguntarLlm): Promise<PedidoWorkflow> {
  const w = (await leerCatalogo()).workflows.find((x) => x.id === pedido.workflow);
  if (!w || enSuIdioma(w)) return pedido;
  const campos = new Map(textosDeWorkflow(await leerWorkflowJson(w.id)).map((t) => [`${t.nodo}/${t.indice}`, t]));
  const detallable = completaPedido(w.etiquetas, [...campos.values()], pedido.archivos.length);
  const seDetalla = (t: PedidoWorkflow["textos"][number]) => detallable && campos.get(`${t.nodo}/${t.indice}`)?.etiqueta !== NEGATIVO && t.valor.trim().split(/\s+/).length <= CORTO;
  const van = pedido.textos.filter((t) => {
    const c = campos.get(`${t.nodo}/${t.indice}`);
    return c && !c.experto && c.etiqueta !== LETRA && c.etiqueta !== HABLADO && t.valor.trim() && (!pareceIngles(t.valor) || seDetalla(t));
  });
  if (!van.length) return pedido;
  try {
    const salida = await preguntar([
      "Translate each text to natural English for an image, video or music generation model.",
      "Keep every detail and add nothing, except in the texts listed under Expand. Keep anything inside quotation marks exactly as written. If a text is already English, return it unchanged.",
      ...(van.some(seDetalla) ? [`Expand: ${JSON.stringify(van.flatMap((t, i) => (seDetalla(t) ? [i + 1] : [])))} (positions, starting at 1). Those are short: after translating, add one or two sentences with setting, light, framing and textures that fit. Never change or add subjects, amounts, colors, style or written words the person asked for.`] : []),
      `Texts: ${JSON.stringify(van.map((t) => t.valor))}`,
      'Answer only JSON, same number of texts in the same order: {"textos": ["…"]}',
    ].join("\n"), "Entender lo que pediste", ctx, { modelo: MODELO_DESCRIBIR });
    const { textos } = JSON.parse(salida.match(/\{[\s\S]*\}/)?.[0] ?? "{}") as { textos?: unknown };
    if (!Array.isArray(textos) || textos.length !== van.length || !textos.every((t) => typeof t === "string" && t.trim())) throw new Error("respuesta incompleta");
    ctx.log(`En inglés para el modelo: ${textos.join(" · ")}`);
    return { ...pedido, textos: pedido.textos.map((t) => (van.includes(t) ? { ...t, valor: (textos[van.indexOf(t)] as string).slice(0, 5000) } : t)) };
  } catch (e) {
    if (ctx.signal?.aborted) throw e;
    ctx.log(`No se pudo pasar al inglés (${e instanceof Error ? e.message : String(e)}): va como lo escribiste.`);
    return pedido;
  }
}
