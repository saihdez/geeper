import { SEGUNDOS_TOMA, TOMAS_ACCION } from "./accion";

// Reservado al sistema. No corresponde a una identidad editable del usuario.
export const VIDEO_LIBRE = "__video_libre__";

/**
 * Algo que se ve pasar («un gato corre en un techo», «un niño en bicicleta»): alguien y lo que hace. Sin esto,
 * se narraba sobre fotos quietas. «Nada» no cuenta: casi siempre es «ninguna cosa».
 */
const ALGUIEN = /^(?:(?:quiero|crea|creame|haz|hazme|genera|generame|muestra|muestrame)\s+)?(?:(?:ver|un video de|video de|que se vea(?:n)?)\s+)?(?:un|una|unos|unas|dos|tres|el|la|los|las|the|a|an|two|three)\s/;
const HACE = /\b(?:corr(?:e|en|iendo)|salt(?:a|an|ando)|brinc(?:a|an|ando)|nadando|vuela|vuelan|volando|camina|caminan|caminando|bail(?:a|an|ando)|persigu(?:e|en|iendo)|trep(?:a|an|ando)|pedale(?:a|an|ando)|patin(?:a|an|ando)|galop(?:a|an|ando)|cae|caen|cayendo|surfe(?:a|an|ando)|(?:en|monta|montando|anda en) (?:bici|bicicleta|moto|patineta|patines|caballo)|runs?|running|jump(?:s|ing)?|swim(?:s|ming)?|fl(?:ies|ying)|danc(?:es|ing)|rid(?:es|ing)|chas(?:es|ing))\b/;

export function sugerirVideo(texto: string) {
  const pedido = texto.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const segundos = Number(pedido.match(/\b(\d+)[ -]*(?:s|seg|segundos?|seconds?)\b/)?.[1] ?? 0);
  const formato = /\b(16:9|horizontal|landscape|panoramico)\b/.test(pedido) ? "16:9"
    : /\b(1:1|cuadrad[ao]|square)\b/.test(pedido) ? "1:1" : "9:16";
  const silencio = /\b(sin (?:voz|narrador|narracion|audio|sonido)|mudo|silent|no voiceover)\b/.test(pedido);
  const narrado = /\b(narrad[oa]|explica\w*|documental|tutorial|con (?:voz|narracion|narrador)|with (?:narration|voiceover)|voiceover|narrated)\b/.test(pedido);
  const maximo = TOMAS_ACCION.length * SEGUNDOS_TOMA;
  const sujeto = pedido.split(HACE, 1)[0] ?? "";
  const movimiento = ALGUIEN.test(pedido.trim()) && HACE.test(pedido) && !/\b(precios?|ventas?|economia|mercado|bolsa|dolar)\b/.test(sujeto);
  const clip = silencio || (!narrado && (
    /\b(clip|toma|escena|shot|scene)\b/.test(pedido) || (segundos <= maximo && (segundos > 0 || movimiento))
  ));
  const tomas = Math.min(TOMAS_ACCION.length, Math.ceil((segundos || 10) / SEGUNDOS_TOMA));
  const estilo = /\b(3d|3 d)\b/.test(pedido) ? "3d"
    : /\b(cinematografic[oa]|cinematic|maxima calidad|fotorrealista|hiperrealista)\b/.test(pedido) ? "real"
    : /\b(animad[oa]|movimiento|animated)\b/.test(pedido) ? "equilibrado" : "rapido";
  return { formato, clip, tomas, segundos, estilo } as const;
}
