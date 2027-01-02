import { SEGUNDOS_TOMA, TOMAS_ACCION } from "./accion";

// Reservado al sistema. No corresponde a una identidad editable del usuario.
export const VIDEO_LIBRE = "__video_libre__";

/**
 * Algo que se ve pasar («un gato corre en un techo», «un niño en bicicleta»): alguien y lo que hace. Sin esto,
 * se narraba sobre fotos quietas. «Nada» no cuenta: casi siempre es «ninguna cosa».
 */
const ALGUIEN = /^(?:(?:quiero|crea|creame|haz|hazme|genera|generame|muestra|muestrame)\s+)?(?:(?:ver|un video de|video de|que se vea(?:n)?)\s+)?(?:un|una|unos|unas|dos|tres|el|la|los|las|the|a|an|two|three)\s/;
const HACE = /\b(?:corr(?:e|en|iendo)|salt(?:a|an|ando)|brinc(?:a|an|ando)|nadando|vuela|vuelan|volando|camina|caminan|caminando|bail(?:a|an|ando)|persigu(?:e|en|iendo)|trep(?:a|an|ando)|pedale(?:a|an|ando)|patin(?:a|an|ando)|galop(?:a|an|ando)|cae|caen|cayendo|surfe(?:a|an|ando)|(?:en|monta|montando|anda en) (?:bici|bicicleta|moto|patineta|patines|caballo)|runs?|running|jump(?:s|ing)?|swim(?:s|ming)?|fl(?:ies|ying)|danc(?:es|ing)|rid(?:es|ing)|chas(?:es|ing))\b/;

const cantidades: Record<string, number> = {
  un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, quince: 15, veinte: 20, treinta: 30,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30,
};

function duracion(pedido: string) {
  let total = 0;
  let fin = 0;
  for (const parte of pedido.matchAll(/\b(\d+(?:[.,]\d+)?|[a-z]+(?=[ -]))[ -]*(min(?:uto|ute)?s?|s|seg|segundos?|seconds?)\b/g)) {
    const [, valor, unidad] = parte;
    if (fin && (!unidad!.startsWith("s") || !/^\s*(?:y|and)?\s*$/.test(pedido.slice(fin, parte.index)))) break;
    const n = cantidades[valor!] ?? Number(valor!.replace(",", "."));
    if (!Number.isFinite(n) || !n) continue;
    fin = parte.index + parte[0].length;
    total += n * (unidad!.startsWith("m") ? 60 : 1);
    if (!unidad!.startsWith("m")) break;
  }
  return total;
}

export function sugerirVideo(texto: string) {
  const pedido = texto.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const segundos = duracion(pedido);
  const formato = /\b(16:9|horizontal|landscape|panoramico)\b/.test(pedido) ? "16:9"
    : /\b(1:1|cuadrad[ao]|square)\b/.test(pedido) ? "1:1" : "9:16";
  const silencio = /\b((?:sin|no quiero) (?:voz|narrador|narracion|locucion|audio|sonido)|mudo|silent|(?:no|without) (?:voice(?:[ -]?over)?|narration|audio|sound))\b/.test(pedido);
  const narrado = /\b(narrad[oa]|explica\w*|documental|tutorial|con (?:voz|narracion|locucion|narrador)|with (?:narration|voiceover)|voiceover|narrated)\b/.test(pedido);
  const contradiccion = silencio && /\b(narrad[oa]|con (?:voz|narracion|locucion|narrador)|with (?:narration|voiceover)|narrated)\b/.test(pedido);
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
  return { formato, clip, tomas, segundos, contradiccion, estilo } as const;
}
