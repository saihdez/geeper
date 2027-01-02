/**
 * «Describir mejor el movimiento»: antes de animar una escena, la IA local reescribe la descripción para
 * el modelo de video. Wan 2.2 recomienda este paso («prompt extension») y trae las instrucciones con las
 * que se entrenó a usarlo; aquí van adaptadas de Wan-Video/Wan2.2 (Apache-2.0, commit 1ea34ff,
 * `wan/utils/system_prompt.py` y `prompt_extend.py`):
 *
 *  - **Con la imagen de la escena** (imagen → video): la descripción con la que se hizo la imagen cuenta
 *    lo que ya se ve, y al modelo le sirve lo que se *mueve*. Sale corta, en inglés y sólo con acción.
 *  - **Sin imagen** (texto → video): se conserva el sujeto y la acción, se detalla cómo ocurre el
 *    movimiento y se suman hasta 4 etiquetas de cine de las que Wan 2.2 conoce (`ETIQUETAS_WAN`).
 *
 * Cambios respecto del original: usa la IA local de Geeper (el original llama a Dashscope, de pago, o baja
 * Qwen2.5 aparte), no mira la imagen (parte de su descripción), no inventa movimientos de cámara (los
 * elige la persona, prompt-camara.ts), varias escenas van en un solo pedido y, si la respuesta no sirve,
 * se anima con la descripción de siempre. Las reglas del original que cambian un pedido por otro no se
 * trajeron.
 *
 * Se apaga con `GEEPER_MEJORAR_PROMPT=0`.
 */
import type { Contexto } from "@/lib/pasos";
import { preguntarLlm } from "./traducir";

/** Una frase corta por escena no necesita el modelo grande (3 min de carga en frío); el de 12b carga en ~10 s. */
export const MODELO_PROMPT_VIDEO = process.env.GEEPER_LLM_PROMPT_VIDEO ?? "gemma4:12b";

export const mejoraActiva = () => process.env.GEEPER_MEJORAR_PROMPT !== "0";

/** Las etiquetas de luz, plano y composición con las que se rotularon los videos de Wan 2.2. */
export const ETIQUETAS_WAN = {
  momento: ["Day time", "Night time", "Dawn time", "Sunrise time"],
  fuente: ["Daylight", "Artificial lighting", "Moonlight", "Practical lighting", "Firelight", "Fluorescent lighting", "Overcast lighting", "Sunny lighting"],
  intensidad: ["Soft lighting", "Hard lighting"],
  angulo: ["Top lighting", "Side lighting", "Underlighting", "Edge lighting"],
  tono: ["Warm colors", "Cool colors", "Mixed colors"],
  plano: ["Medium shot", "Medium close-up shot", "Wide shot", "Medium wide shot", "Close-up shot", "Extreme close-up shot", "Extreme wide shot"],
  composicion: ["Center composition", "Balanced composition", "Symmetrical composition", "Left-heavy composition", "Right-heavy composition", "Short-side composition"],
} as const;

export interface EscenaParaMejorar {
  /** La descripción de partida: la de la imagen, lo escrito por la persona o lo que se dice en la escena. */
  base: string;
  /** Lo que dice la voz en la escena: contexto, no algo que haya que mostrar. */
  narracion?: string;
  /** El video parte de la imagen de la escena. */
  conImagen: boolean;
  /** `base` describe lo que se ve en esa imagen (si no, la IA no sabe qué hay y pide movimientos seguros). */
  describeImagen?: boolean;
  segundos: number;
  /** Lo que la persona ya eligió (cámara, luz, look), en inglés: se agrega después y no se repite ni se contradice. */
  elegido?: string[];
}

const MAX_PALABRAS = { conImagen: 70, sinImagen: 120 };
const MIN_PALABRAS = 6;

const lista = (v: readonly string[]) => v.join(", ");

/**
 * Qué se le pide para cada escena: `motion` (parte de una imagen que se conoce: sólo lo que se mueve),
 * `gentle` (parte de una imagen que la IA no conoce: movimiento suave, sin nombrar nada) o `full` (sólo
 * texto: la escena completa con etiquetas de cine).
 */
export type ModoMejora = "motion" | "gentle" | "full";

export const modoDe = (x: Pick<EscenaParaMejorar, "conImagen" | "describeImagen">): ModoMejora => (!x.conImagen ? "full" : x.describeImagen ? "motion" : "gentle");

/**
 * Las reglas para la IA (inglés: el resultado va en inglés y así no mezcla idiomas). Con un ejemplo por
 * modo, como el original: un modelo chico sigue mejor un ejemplo que una regla (probado con uno de 30B:
 * sin ejemplos repetía la descripción de la imagen y escribía «time: Day time, light source: …»).
 */
export function instruccionesMejora(): string {
  const e = ETIQUETAS_WAN;
  return [
    "You rewrite scene descriptions into prompts for the Wan 2.2 video model. Each scene becomes one short clip of a narrated video. Each scene has a \"mode\" that says what to write.",
    "",
    "Rules for every mode:",
    "- English only, whatever the input language. One paragraph, present tense, plain description.",
    "- Keep the subject and the action of the description. Never add people, animals or objects it does not mention.",
    "- One simple, continuous motion that fits \"clip_seconds\", and how it unfolds.",
    "- \"narration\" is context only: nobody speaks it, and no text, captions or logos appear.",
    "- Never describe camera movement, lenses or film stock. Never repeat or contradict \"already_chosen\": those words are appended afterwards.",
    "- No mood or literary phrases (\"full of energy\", \"evokes calm\") and no quality tags (\"4k\", \"masterpiece\").",
    "",
    "mode \"motion\": the clip starts from a picture that already shows what \"description\" says.",
    `- Write only what moves, in at most ${MAX_PALABRAS.conImagen} words. Name the subject in two or three words so the motion has an owner.`,
    "- Leave out everything static the picture already shows: clothes, colors, furniture, background, light.",
    "- If the description is an instruction (\"make the cat jump\"), turn it into that motion.",
    "- If nothing would move, add subtle natural motion: breathing, a slight turn of the head, hands, steam, leaves, water.",
    "- Example. description: \"A fisherman in a yellow raincoat sits on a wooden pier at dawn, fog over the lake\" → \"The fisherman slowly reels in the line and lifts the rod, his shoulders shifting, while fog drifts across the water and small ripples spread around the float.\"",
    "",
    "mode \"gentle\": the clip starts from a picture you cannot see, and \"description\" is only what the narrator says.",
    "- Do not name any subject, person, object or place, and add no labels. At most 30 words of slow, natural motion that suits any picture.",
    "- Example → \"Subtle natural motion: the main subject shifts slightly and breathes, small details in the background move gently, light changes softly.\"",
    "",
    "mode \"full\": the clip is generated from text alone.",
    `- Between 40 and ${MAX_PALABRAS.sinImagen} words. Complete the subject (appearance, number, posture) and the background in concrete detail, and describe the motion.`,
    "- Start with at most 4 labels in total, chosen from these lists, written as plain words separated by commas, without the list names:",
    `  ${lista(e.momento)} (Day time unless stated)`,
    `  ${lista(e.fuente)}`,
    `  ${lista(e.intensidad)}`,
    `  ${lista(e.angulo)}`,
    `  ${lista(e.tono)}`,
    `  ${lista(e.plano)} (Medium shot or Wide shot unless stated)`,
    `  ${lista(e.composicion)}`,
    "- If the description names a visual style (anime, watercolor, 3D render), start with the style and use no labels at all.",
    "- If the sky is visible, make it a deep blue sky so it does not blow out.",
    "- Example. description: \"una niña con dos burros en el campo\" → \"Sunny lighting, edge lighting, medium close-up shot, warm colors. A girl of about eleven sits cross-legged in a field of tall grass with two small fluffy donkeys standing behind her. She wears a simple floral dress and twin braids, and gently touches the wild flowers beside her while the donkeys flick their ears and the grass sways in the wind.\"",
    "- Example with a style. description: \"anime, a boy flies a kite on a hill\" → \"Anime style. A boy in a striped shirt stands on a grassy hill and pulls the string of a red kite, leaning back as it climbs and dips, his hair and the grass moving in the wind under a deep blue sky.\"",
    "",
    "Answer with JSON only: {\"scenes\":[{\"n\":1,\"prompt\":\"…\"}]} with one entry per input scene and the same \"n\".",
  ].join("\n");
}

const recortar = (t: string, max: number) => (t.length > max ? `${t.slice(0, max).trimEnd()}…` : t);

/** El pedido completo: las reglas y las escenas en JSON. */
export function pedidoMejora(escenas: readonly EscenaParaMejorar[]): string {
  const datos = escenas.map((x, i) => ({
    n: i + 1,
    mode: modoDe(x),
    clip_seconds: Math.round(x.segundos * 10) / 10,
    description: recortar(x.base.trim(), 1200),
    ...(x.narracion?.trim() && x.narracion.trim() !== x.base.trim() ? { narration: recortar(x.narracion.trim(), 400) } : {}),
    ...(x.elegido?.length ? { already_chosen: x.elegido } : {}),
  }));
  return `${instruccionesMejora()}\n\nScenes:\n${JSON.stringify(datos, null, 1)}`;
}

/** Una respuesta sirve si es una frase en inglés de un largo razonable; si no, null (se usa la de siempre). */
export function revisarMejora(texto: unknown, conImagen: boolean): string | null {
  if (typeof texto !== "string") return null;
  const sinComillas = (x: string) => x.trim().replace(/^["'«“]+|["'»”]+$/g, "").trim();
  const t = sinComillas(sinComillas(texto.replace(/\s+/g, " ")).replace(/^(rewritten )?prompt\s*:\s*/i, ""));
  if (!t) return null;
  // Chino, japonés o coreano: el modelo copió un ejemplo o no tradujo.
  if (/[぀-ヿ㐀-鿿가-힯]/.test(t)) return null;
  // Español sin traducir (sin «los» ni «las»: Los Angeles, Las Vegas).
  if (/[ñ¿¡]|\b(el|la|una|unos|con|para|está|mientras)\b/i.test(t)) return null;
  const palabras = t.split(" ").length;
  // Un margen sobre el tope pedido: los modelos se pasan un poco y cortar a la mitad es peor.
  const tope = Math.round((conImagen ? MAX_PALABRAS.conImagen : MAX_PALABRAS.sinImagen) * 1.4);
  if (palabras < MIN_PALABRAS || palabras > tope) return null;
  return t;
}

/** Lee la respuesta de la IA: la descripción nueva de cada escena, o null donde no sirvió. */
export function leerMejoras(crudo: string, escenas: readonly EscenaParaMejorar[]): (string | null)[] {
  let filas: unknown = null;
  try {
    const j = JSON.parse(crudo.match(/\{[\s\S]*\}/)?.[0] ?? "null") as { scenes?: unknown } | null;
    filas = j?.scenes;
  } catch {
    /* abajo */
  }
  const porN = new Map<number, unknown>();
  if (Array.isArray(filas)) {
    for (const [i, f] of filas.entries()) {
      const o = (f ?? {}) as { n?: unknown; prompt?: unknown };
      // Sin «n» (o repetido), vale el orden sólo si vinieron todas.
      const n = typeof o.n === "number" && !porN.has(o.n) ? o.n : filas.length === escenas.length ? i + 1 : NaN;
      if (Number.isFinite(n)) porN.set(n, o.prompt);
    }
  }
  return escenas.map((x, i) => revisarMejora(porN.get(i + 1), x.conImagen));
}

export interface OpcionesMejora {
  /** Para pruebas: quién responde en vez de la IA local. */
  preguntar?: (prompt: string) => Promise<string>;
}

/**
 * Reescribe las descripciones de varias escenas en un solo pedido a la IA local (usa la tarjeta un
 * momento, antes de que la tome el modelo de video). Devuelve una por escena, en el mismo orden; la que
 * no se pudo mejorar queda como estaba. Nunca falla: si la IA no responde, se anima con lo de siempre.
 */
export async function mejorarPromptsVideo(escenas: readonly EscenaParaMejorar[], ctx: Contexto & { signal?: AbortSignal }, op: OpcionesMejora = {}): Promise<{ prompt: string; mejorado: boolean }[]> {
  const igual = () => escenas.map((x) => ({ prompt: x.base, mejorado: false }));
  if (!escenas.length || (!op.preguntar && !mejoraActiva())) return igual();
  try {
    const pedido = pedidoMejora(escenas);
    const crudo = op.preguntar ? await op.preguntar(pedido) : await preguntarLlm(pedido, "Describir el movimiento", ctx, { modelo: MODELO_PROMPT_VIDEO });
    const nuevas = leerMejoras(crudo, escenas);
    const hechas = nuevas.filter(Boolean).length;
    if (hechas < escenas.length) ctx.log(`Describir el movimiento: ${escenas.length - hechas} de ${escenas.length} quedan con su descripción de siempre.`);
    return escenas.map((x, i) => (nuevas[i] ? { prompt: nuevas[i], mejorado: true } : { prompt: x.base, mejorado: false }));
  } catch (e) {
    if (ctx.signal?.aborted) throw e;
    ctx.log(`Describir el movimiento: la IA no respondió (${e instanceof Error ? e.message.split("\n")[0] : e}); sigo con la descripción de siempre.`);
    return igual();
  }
}
