/**
 * Puente con la cuenta de Adobe Firefly de la persona. Adobe no permite que otro programa genere con una cuenta
 * personal, así que Geeper no entra en ella: deja el pedido listo, abre la página y recibe lo que la persona descargó.
 */
export const QUE_FIREFLY = ["video", "image", "audio"] as const;
export type QueFirefly = (typeof QUE_FIREFLY)[number];
export const urlFirefly = (que: QueFirefly) => `https://firefly.adobe.com/${que}`;
export const EXT_FIREFLY = { ".mp4": "video", ".mov": "video", ".webm": "video", ".png": "imagen", ".jpg": "imagen", ".jpeg": "imagen", ".webp": "imagen", ".mp3": "audio", ".wav": "audio", ".m4a": "audio" } as const;

const FORMA: Record<string, string> = { "9:16": "vertical 9:16", "16:9": "horizontal 16:9", "1:1": "cuadrado 1:1" };

/** Lo que se pega en Firefly para una escena: qué se ve, cómo y con qué forma. */
export function pedidoFirefly(que: QueFirefly, e: { descripcion: unknown; texto: string; segundos: number }, formato: string): string {
  const escena = (typeof e.descripcion === "string" && e.descripcion.trim() ? e.descripcion : e.texto).trim().replace(/[.\s]+$/, "");
  const segundos = Math.max(1, Math.ceil(e.segundos));
  if (que === "audio") return `Sonido ambiente de esta escena, sin voces ni música: ${escena}. Dura ${segundos} segundos.`;
  const forma = `Formato ${FORMA[formato] ?? formato}. Sin textos, logos ni marcas de agua.`;
  return que === "image"
    ? `${escena}. Fotografía realista, nítida y con luz natural. ${forma}`
    : `${escena}. Una sola toma sin cortes, con un movimiento de cámara suave y natural, ${segundos} segundos. ${forma}`;
}
