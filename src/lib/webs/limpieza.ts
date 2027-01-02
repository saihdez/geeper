/**
 * Lo que hace que una web parezca hecha por una IA y se puede quitar sin cambiar lo que dice: emojis de adorno,
 * «¡¡…!!», el punto final de un botón y los brillos de neón. Lo que escribe la IA sale limpio solo; lo que escribió
 * la persona se le muestra antes. Puro. Las señales salen de unslop (Damir Sokolovsky, CC BY 4.0).
 */
import { leerColor } from "../colores-marca";
import type { Datos, Seccion, Web } from "./esquema";

const EMOJI = String.raw`(?![©®™])(?:\p{RI}{2}|(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F)\p{EMod}?(?:\u200D\p{Extended_Pictographic}\uFE0F?\p{EMod}?)*)`;
const EMOJIS = new RegExp(EMOJI, "gu");
const SOLO_EMOJI = new RegExp(String.raw`<(span|i|b|div|p)\b[^>]*>\s*(?:${EMOJI}\s*)+</\1>`, "gu");
const REPETIDOS = /([!¡])\1+/g;

export const tieneAdornos = (t: string) => t.search(EMOJIS) >= 0 || t.search(REPETIDOS) >= 0;

/** El texto sin emojis ni signos repetidos; igual que antes si no tenía, o si era sólo eso. */
export function sinAdornos(t: string): string {
  if (!tieneAdornos(t)) return t;
  const limpio = t.replace(EMOJIS, " ").replace(REPETIDOS, "$1").replace(/[ \t]{2,}/g, " ").replace(/ +([.,;:!?)»])/g, "$1").replace(/^[ \t]+|[ \t]+$/gm, "").trim();
  return /[\p{L}\p{N}]/u.test(limpio) ? limpio : t;
}

/** Un botón, además, no lleva punto final (los puntos suspensivos se quedan). */
const botonLimpio = (t: string) => sinAdornos(t).replace(/(?<!\.)\.$/, "");

export interface CambioTexto { antes: string; despues: string }

function limpiarSeccion(s: Seccion, cambios: CambioTexto[]): Seccion {
  const pasar = (t: string, f = sinAdornos) => {
    const despues = f(t);
    if (despues !== t) cambios.push({ antes: t, despues });
    return despues;
  };
  const d: Datos = { ...s.datos };
  for (const c of ["sobretitulo", "titulo", "texto"] as const) if (d[c]) d[c] = pasar(d[c]);
  if (d.boton) d.boton = pasar(d.boton, botonLimpio);
  if (d.items) {
    d.items = d.items.map((i) => ({
      ...i, titulo: pasar(i.titulo), texto: pasar(i.texto),
      ...(i.etiqueta ? { etiqueta: pasar(i.etiqueta) } : {}),
      ...(i.puntos ? { puntos: i.puntos.map((p) => pasar(p)) } : {}),
    }));
  }
  return { ...s, datos: d };
}

/** La web sin adornos en sus textos y qué cambió; la misma web si no había nada. */
export function limpiarWeb(web: Web): { web: Web; cambios: CambioTexto[] } {
  const cambios: CambioTexto[] = [];
  const secciones = web.secciones.map((s) => limpiarSeccion(s, cambios));
  return cambios.length ? { web: { ...web, secciones }, cambios } : { web, cambios };
}

// ── Lo que propone la IA del diseñador ───────────────────────────────────────────────────────────

const PIDE_EMOJI = /emoji|emotic[oó]n|carita/i;
const PIDE_BRILLO = /brill|ne[oó]n|resplandor|degradad|gradient|mesh|malla|glow|morad|violeta|purple/i;

/** Lo que la persona pidió o ya tenía en su página no se le quita. */
export function permisosDe(pedido: string, textos: (string | undefined)[]): { emojis: boolean; brillos: boolean } {
  return { emojis: PIDE_EMOJI.test(pedido) || tieneAdornos(pedido) || textos.some((t) => t && tieneAdornos(t)), brillos: PIDE_BRILLO.test(pedido) };
}
export type Permisos = ReturnType<typeof permisosDe>;

function esMorado(hex: string): boolean {
  const c = leerColor(hex);
  if (!c) return false;
  const max = Math.max(c.r, c.g, c.b), min = Math.min(c.r, c.g, c.b);
  // Entre azul violáceo y magenta: el azul manda, el rojo le gana al verde y el color es vivo.
  return max === c.b && c.r > c.g && (max - min) / (max || 1) > 0.4 && (c.r - c.g) / (max - min) > 0.15;
}

/** Un brillo de neón alrededor o un degradado morado. */
export function esBrillo(prop: string, valor: string): boolean {
  if (/^(box|text)-shadow$/.test(prop)) return /(?:^|,)\s*(?:#\S+\s+|rgba?\([^)]*\)\s+)?0(?:px)?\s+0(?:px)?\s+(?!0)\d/.test(valor);
  return /^background(-image)?$/.test(prop) && /gradient\(/.test(valor) && (valor.match(/#[0-9a-f]{3,8}\b/gi) ?? []).some(esMorado);
}

export function limpiarHtml(html: string, p: Permisos): string {
  const sinEmojis = p.emojis ? html : html.replace(SOLO_EMOJI, "").replace(/>([^<]+)/g, (_, t: string) => `>${tieneAdornos(t) ? t.replace(EMOJIS, "").replace(REPETIDOS, "$1").replace(/ {2,}/g, " ").replace(/^ /, "") : t}`);
  if (p.brillos) return sinEmojis;
  return sinEmojis.replace(/(\sstyle\s*=\s*)(["'])(.*?)\2/gi, (_, a: string, c: string, v: string) =>
    `${a}${c}${v.split(";").filter((x) => { const i = x.indexOf(":"); return i < 0 || !esBrillo(x.slice(0, i).trim().toLowerCase(), x.slice(i + 1)); }).join(";")}${c}`);
}
