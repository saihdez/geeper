import { SEGUNDOS_TOMA, TOMAS_ACCION } from "./accion";

// Reservado al sistema. No corresponde a una identidad editable del usuario.
export const VIDEO_LIBRE = "__video_libre__";

export function sugerirVideo(texto: string) {
  const pedido = texto.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const segundos = Number(pedido.match(/\b(\d+)[ -]*(?:s|seg|segundos?|seconds?)\b/)?.[1]);
  const formato = /\b(16:9|horizontal|landscape|panoramico)\b/.test(pedido) ? "16:9"
    : /\b(1:1|cuadrad[ao]|square)\b/.test(pedido) ? "1:1" : "9:16";
  const silencio = /\b(sin (?:voz|narrador|narracion|audio|sonido)|mudo|silent|no voiceover)\b/.test(pedido);
  const narrado = /\b(narrad[oa]|explica\w*|documental|tutorial|con voz|voiceover|narrated)\b/.test(pedido);
  const clip = silencio || (!narrado && ((segundos > 0 && segundos <= 15) || /\b(clip|toma|escena|shot|scene)\b/.test(pedido)));
  const tomas = Math.min(TOMAS_ACCION.length, Math.ceil((segundos || 10) / SEGUNDOS_TOMA));
  const estilo = /\b(3d|3 d)\b/.test(pedido) ? "3d"
    : /\b(cinematografic[oa]|cinematic|maxima calidad|fotorrealista|hiperrealista)\b/.test(pedido) ? "real"
    : /\b(animad[oa]|movimiento|animated)\b/.test(pedido) ? "equilibrado" : "rapido";
  return { formato, clip, tomas, estilo } as const;
}
