/**
 * «Automático» de ShadyAI: para cada pedido mira qué tan difícil es y de qué tipo, y elige el modelo más barato
 * que lo resuelve bien. Lo fácil va a los gratis (Nemotron o la IA de esta PC), el código y lo difícil a Claude o
 * ChatGPT, y lo más difícil al más capaz. Cada mensaje se vuelve a decidir, así que la charla salta de modelo
 * cuando cambia lo que se pide. Si el elegido falla, sigue con el siguiente de la lista.
 *
 * Todo es por reglas (sin preguntarle a otro modelo): no gasta nada y decide al instante.
 */

export type NivelTarea = "simple" | "normal" | "dificil" | "maximo";
export type TipoTarea = "codigo" | "razonar" | "escribir" | "charla";

export interface Clasificacion {
  nivel: NivelTarea;
  tipo: TipoTarea;
  /** Parece llevar datos privados (contraseñas, clientes, correos, teléfonos): no va a los gratis de internet. */
  privado: boolean;
  imagenes: boolean;
}

export interface Disponibles {
  /** Los ids que el servicio ofrece hoy (los de `/estado`: claude:…, chatgpt:…, basalt:qwen4, gguf:…). */
  modelos: readonly string[];
  /** Hay clave de NVIDIA: Nemotron Lightning y Ultra. */
  nube: boolean;
  /** Hay IA local con llama.cpp («local»). */
  local: boolean;
}

const CODIGO = /```|=>|\b(c[oó]digo|code|funci[oó]n|function|bug|error|excepci[oó]n|stack ?trace|typescript|javascript|python|sql|regex|api|endpoint|compila|refactor|script|clase|m[eé]todo|variable|repo|commit|git|docker|json|html|css|react|next\.?js|prisma|test(s|ea)?|depura|debug)\b/i;
const RAZONAR = /\b(anali[zc]a|compara|por qu[eé]|estrategia|plan(ea|ifica)?|decid[ea]|eval[uú]a|pros y contras|demuestra|calcula|matem[aá]tic|l[oó]gica|arquitectura|investiga|diagn[oó]stic|optimiza|conviene|recomienda)\b/i;
const ESCRIBIR = /\b(escribe|redacta|gui[oó]n|art[ií]culo|correo|carta|post|publicaci[oó]n|historia|cuento|res[uú]me(n)?|traduce|reescribe|mejora (este|el) texto|descripci[oó]n)\b/i;
const CORTO = /^(hola|buenas|gracias|ok|vale|perfecto|s[ií]|no|qu[eé] tal|c[oó]mo est[aá]s)\b|\b(t[ií]tulo|un nombre para|sin[oó]nimo|ortograf[ií]a|en una (l[ií]nea|palabra|frase)|traduce (esta|la) (palabra|frase))\b/i;
const MAXIMO = /\b(lo mejor posible|a fondo|muy detallad|exhaustiv|piensa (bien|mucho|con calma)|con mucho cuidado|cr[ií]tico|lo m[aá]s preciso)\b/i;
const PRIVADO = /\b(contrase[ñn]a|password|clave (secreta|privada|de acceso)|token|tarjeta de cr[eé]dito|cvv|confidencial|datos (del|de mi|de los) client|n[uú]mero de cuenta|c[eé]dula|curp|rfc|dpi|pasaporte|historial m[eé]dico)\b|[\w.+-]+@[\w-]+\.[\w.]+|\+?\d[\d -]{8,}\d/i;

/** Lo que pide el último mensaje, con la charla de contexto. */
export function clasificar(mensajes: readonly { rol: "persona" | "ia"; texto: string }[], imagenes = 0): Clasificacion {
  const ultimo = [...mensajes].reverse().find((m) => m.rol === "persona")?.texto ?? "";
  const total = mensajes.reduce((n, m) => n + m.texto.length, 0);
  const privado = mensajes.some((m) => m.rol === "persona" && PRIVADO.test(m.texto));
  const tipo: TipoTarea = CODIGO.test(ultimo) ? "codigo" : RAZONAR.test(ultimo) ? "razonar" : ESCRIBIR.test(ultimo) ? "escribir" : "charla";
  let nivel: NivelTarea;
  if (MAXIMO.test(ultimo) || (tipo === "codigo" && ultimo.length > 4000)) nivel = "maximo";
  else if ((tipo === "codigo" && ultimo.length > 600) || tipo === "razonar" || ultimo.length > 2500 || total > 20_000) nivel = "dificil";
  else if (tipo === "charla" && ultimo.length < 200 && (CORTO.test(ultimo) || ultimo.length < 60)) nivel = "simple";
  else nivel = "normal";
  return { nivel, tipo, privado, imagenes: imagenes > 0 };
}

/** «chatgpt:gpt-6.2-sol» → [6.2, "sol"]. */
function gpt(id: string): [number, string] | null {
  const m = /^chatgpt:gpt-(\d+(?:\.\d+)?)-([a-z]+)$/.exec(id);
  return m ? [Number(m[1]), m[2]!] : null;
}
/** El ChatGPT más nuevo de una familia (astra, sol, terra, luna), si está. */
function ultimoGpt(modelos: readonly string[], familia: string): string | null {
  let mejor: [number, string] | null = null;
  for (const id of modelos) { const g = gpt(id); if (g && g[1] === familia && (!mejor || g[0] > mejor[0])) mejor = [g[0], id]; }
  return mejor?.[1] ?? null;
}

/** Qwen4 35B con el adaptador para programar (llama-local.ts). */
export const QWEN4_CODIGO = "gguf:Qwen4-35B-A3B-Fable-5-Coding.gguf";
const LOCALES = ["basalt:qwen4", "lms:qwen4-35b-a3b", QWEN4_CODIGO, "local"];
const deInternetGratis = (id: string) => id.startsWith("nemotron");
const veImagenes = (id: string) => id.startsWith("claude:") || id.startsWith("chatgpt:");

/**
 * Los modelos a probar, en orden: el primero es el elegido y los demás, el respaldo si falla. Respeta los que
 * la persona apagó en «Elegir modelos» (`evitar`).
 */
export function rutaAutomatica(c: Clasificacion, d: Disponibles, evitar: readonly string[] = [], largo = 0): string[] {
  const luna = ultimoGpt(d.modelos, "luna"), sol = ultimoGpt(d.modelos, "sol"), astra = ultimoGpt(d.modelos, "astra");
  const escalera: Record<NivelTarea, (string | null)[]> = {
    simple: ["nemotron-lightning", ...LOCALES, "claude:haiku", luna],
    normal: c.tipo === "codigo"
      ? ["claude:sonnet", sol, "nemotron-ultra", ...LOCALES]
      : ["nemotron-ultra", "basalt:qwen4", "claude:sonnet", sol, "local"],
    dificil: ["claude:opus", astra, "claude:sonnet", "nemotron-ultra", ...LOCALES],
    maximo: ["claude:fable", "claude:opus", astra, "nemotron-ultra", ...LOCALES],
  };
  const hay = (id: string) =>
    id === "local" ? d.local : id.startsWith("nemotron") ? d.nube : d.modelos.includes(id);
  // Qwen4 35B: con basalt si está, si no por LM Studio. El de programar, sólo para código.
  const conQwen4 = escalera[c.nivel].flatMap((id) => (id === "basalt:qwen4" ? [id, "lms:qwen4-35b-a3b"] : [id]));
  let ruta = conQwen4.filter((id): id is string => !!id && hay(id) && !evitar.includes(id) && (id !== QWEN4_CODIGO || c.tipo === "codigo"));
  // Con imágenes sólo sirven Claude y ChatGPT; si no hay ninguno de esta escalera, cualquiera de ellos.
  if (c.imagenes) {
    const ven = ruta.filter(veImagenes);
    ruta = ven.length ? ven : ["claude:sonnet", "claude:opus", "claude:haiku", sol, astra, luna].filter((id): id is string => !!id && hay(id) && !evitar.includes(id));
  }
  // Lo privado no sale a los gratis de internet; primero lo de esta PC. Si además es difícil, antes que nada
  // Magnitude (el modelo más grande de esta PC): tarda más, pero piensa mejor y nada sale.
  if (c.privado) {
    // «auto» si está; si no, el primero de Magnitude en la lista, que viene del más capaz al menos.
    const mag = ["magnitude:auto", ...d.modelos.filter((id) => id.startsWith("magnitude:"))].find((id) => hay(id) && !evitar.includes(id));
    const grande = (c.nivel === "dificil" || c.nivel === "maximo") && mag ? [mag] : [];
    ruta = [...grande, ...ruta.filter((id) => LOCALES.includes(id)), ...ruta.filter((id) => !LOCALES.includes(id) && !deInternetGratis(id))];
  }
  // Una charla muy larga no cabe en la IA de esta PC de siempre (basalt sí aguanta 64k).
  if (largo > 24_000) ruta = ruta.filter((id) => id !== "local");
  return [...new Set(ruta)];
}

/** «Automático sin censura»: sólo los modelos sin censura de esta PC (nada sale de la computadora). */
export const AUTO_SIN_CENSURA = "auto-sin-censura";
export const esSinCensura = (id: string) => /abliterated|uncensored|heretic|sin[ -]censura/i.test(id);

/**
 * Los sin censura a probar, en orden. Qwen4 35B es el más capaz y el mejor para código; el Huihui Qwen3.8 cabe
 * entero en la tarjeta y responde rápido; los Gemma no van primero para código.
 */
export function rutaSinCensura(c: Clasificacion, d: Disponibles, evitar: readonly string[] = []): string[] {
  const hay = d.modelos.filter((id) => esSinCensura(id) && !evitar.includes(id));
  const de = (re: RegExp) => hay.filter((id) => re.test(id));
  const qwen4 = de(/qwen4/i), huihui = de(/huihui|qwen3/i), gemmaRapido = de(/gemma.*26b/i), gemmaFino = de(/gemma.*31b/i);
  const orden = c.nivel === "simple" ? [huihui, gemmaRapido, qwen4, gemmaFino]
    : c.tipo === "codigo" ? [qwen4, huihui, gemmaFino, gemmaRapido]
    : c.nivel === "normal" ? [qwen4, huihui, gemmaFino, gemmaRapido]
    : [qwen4, gemmaFino, huihui, gemmaRapido];
  return [...new Set([...orden.flat(), ...hay])];
}

const NIVEL_TEXTO: Record<NivelTarea, string> = { simple: "algo rápido", normal: "algo normal", dificil: "algo difícil", maximo: "lo más difícil" };
const TIPO_TEXTO: Record<TipoTarea, string> = { codigo: "código", razonar: "pensar y decidir", escribir: "escribir", charla: "conversar" };

/** Por qué eligió ese modelo, para mostrarlo debajo de la respuesta. */
export function razonDe(c: Clasificacion, saltos = 0): string {
  const partes = [`${TIPO_TEXTO[c.tipo]}, ${NIVEL_TEXTO[c.nivel]}`];
  if (c.imagenes) partes.push("con imágenes");
  if (c.privado) partes.push("parece privado: primero esta PC");
  if (saltos > 0) partes.push(saltos === 1 ? "el primero falló" : `fallaron ${saltos} antes`);
  return partes.join(" · ");
}
