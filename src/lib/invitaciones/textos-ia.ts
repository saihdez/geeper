/**
 * Mejorar con IA los textos de detalles de la invitación: código de vestimenta, colores a evitar, regalos y
 * hashtag. Pule lo escrito (ortografía, tono cálido, más corto) y propone lo que falte. Sin IA: limpia
 * mayúsculas y espacios y arma un hashtag con los nombres y el año.
 */
import { z } from "zod";
import { TIPOS_INFO } from "./catalogo";
import type { Tipo } from "./esquema";

export const LIMITES = { dressEstilo: 40, evitar: 120, regalos: 300, hashtag: 40 } as const;
export type CampoTexto = keyof typeof LIMITES;

export interface PedidoTextos {
  tipo: Tipo;
  nombres: string;
  fecha: string;
  idea?: string;
  textos: Partial<Record<CampoTexto, string>>;
}

export const TextosIa = z.object({
  dressEstilo: z.string().optional(),
  evitar: z.string().optional(),
  regalos: z.string().optional(),
  hashtag: z.string().optional(),
  nota: z.string().optional(),
});

export function promptTextos(d: PedidoTextos): string {
  const evento = `${TIPOS_INFO[d.tipo].nombre} de ${d.nombres || "quien invita"}, el ${d.fecha}${d.idea ? `, con tema «${d.idea}»` : ""}`;
  return [
    `Mejora los textos de una invitación digital para: ${evento}. Español de México, cálido y elegante, sin emojis.`,
    `Textos actuales (vacío = no hay): ${JSON.stringify(d.textos)}`,
    "Reglas:",
    `- dressEstilo: el código de vestimenta en 1 a 4 palabras (ej. «Formal», «Etiqueta rigurosa», «Cóctel»). Máximo ${LIMITES.dressEstilo} letras. Si ya hay uno, sólo corrígelo; no lo cambies por otro estilo.`,
    `- evitar: qué colores o prendas evitar, en una frase corta y amable (ej. «Te pedimos evitar el blanco, reservado para la quinceañera»). Máximo ${LIMITES.evitar} letras. Si está vacío, déjalo vacío salvo que sea una boda o XV (ahí sugiere evitar el blanco).`,
    `- regalos: una o dos frases cálidas y con tacto; si menciona dinero, efectivo o sobre, dilo con delicadeza («lluvia de sobres», «muestra de cariño en sobre»). Máximo ${LIMITES.regalos} letras. Conserva datos concretos (mesa de regalos, números de cuenta, tiendas) tal cual.`,
    `- hashtag: uno corto y fácil de escribir, sin espacios ni acentos, con # al inicio (ej. #MisXVMariangel). Máximo ${LIMITES.hashtag} letras. Si ya hay uno, sólo corrígelo.`,
    "- No inventes datos (lugares, cuentas, nombres). No repitas el título del evento.",
    "- nota: una frase para quien organiza con lo que cambiaste.",
    'Formato: JSON { "dressEstilo", "evitar", "regalos", "hashtag", "nota" }.',
  ].join("\n");
}

const limpiar = (s: string | undefined, max: number) => {
  const t = (s ?? "").replace(/\s+/g, " ").trim();
  return t ? (t.length > max ? `${t.slice(0, max - 1).replace(/\s+\S*$/, "")}…` : t) : "";
};

const sinGritos = (s: string) => (s.length > 3 && s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s);

export function hashtagDe(d: Pick<PedidoTextos, "tipo" | "nombres" | "fecha">): string {
  const palabras = d.nombres.split(/\s*(?:&|\by\b|,|\+)\s*/i).map((p) => p.trim().split(/\s+/)[0] ?? "").filter(Boolean)
    .map((p) => p.normalize("NFD").replace(/[^A-Za-z0-9]/g, "")).map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase());
  const pre = d.tipo === "xv" ? "MisXV" : d.tipo === "boda" ? "Boda" : "";
  const base = palabras.length > 1 ? `${palabras.join("Y")}${d.fecha.slice(0, 4)}` : `${pre}${palabras[0] ?? "Fiesta"}`;
  return `#${base}`.slice(0, LIMITES.hashtag);
}

/** Sin IA: limpia lo escrito y, si falta, pone el hashtag. */
export function textosPulidos(d: PedidoTextos): Record<CampoTexto, string> {
  const t = d.textos;
  const hashtag = limpiar(t.hashtag, LIMITES.hashtag).replace(/\s+/g, "");
  return {
    dressEstilo: sinGritos(limpiar(t.dressEstilo, LIMITES.dressEstilo)),
    evitar: sinGritos(limpiar(t.evitar, LIMITES.evitar)),
    regalos: sinGritos(limpiar(t.regalos, LIMITES.regalos)),
    hashtag: hashtag ? (hashtag.startsWith("#") ? hashtag : `#${hashtag}`) : hashtagDe(d),
  };
}

/** Lo que devolvió la IA, dentro de los límites; lo vacío o ausente se queda como estaba. */
export function textosDeIa(r: z.infer<typeof TextosIa>, d: PedidoTextos): Record<CampoTexto, string> {
  const base = textosPulidos(d);
  const out = { ...base };
  for (const k of Object.keys(LIMITES) as CampoTexto[]) {
    const v = limpiar(r[k], LIMITES[k]);
    if (v) out[k] = k === "hashtag" ? `#${v.replace(/^#+/, "").replace(/[^\p{L}\p{N}_]/gu, "")}`.slice(0, LIMITES.hashtag) : v;
  }
  return out;
}
