/**
 * «¿Qué quieres hacer?» de Workflows. Cada objetivo dice qué recetas lo cumplen (`etiquetas` del catálogo, en inglés),
 * cuáles van primero en una tarjeta de 16 GB (`recetas`, la mejor al inicio), si parte de un archivo de la persona y,
 * si lo hay, el lugar de Geeper que ya lo resuelve (`enlace`). `icono` es un nombre de iconos-secciones.tsx. Textos: «workflows.objetivo.<id>».
 */
export const OBJETIVOS: { id: string; icono: string; etiquetas: string[]; archivo?: true; recetas?: string[]; enlace?: string }[] = [
  { id: "imagen", enlace: "/imagen", icono: "/media", etiquetas: ["Text to Image"], recetas: ["image_z_image_turbo", "image_z_image_turbo_int8"] },
  { id: "cambiarFoto", icono: "/imagen", archivo: true, etiquetas: ["Image Edit", "Inpainting", "Outpainting", "Style Reference", "Style Transfer", "Relight"], recetas: ["image_flux2_klein_image_edit_4b_distilled", "image_moss_image_edit"] },
  { id: "animarFoto", icono: "/editar/video", archivo: true, etiquetas: ["Image to Video", "FLF2V"], recetas: ["video_wan2_2_5B_ti2v"] },
  { id: "accion", icono: "/videos", etiquetas: ["Text to Video"], enlace: "/nuevo?modo=accion" },
  { id: "mejorarFoto", icono: "lupa", archivo: true, etiquetas: ["Image Upscale"], recetas: ["utility_seedvr2_3b_int8_upscale_image"] },
  { id: "quitarFondo", enlace: "/fondo", icono: "/fondo", archivo: true, etiquetas: ["Remove Background"], recetas: ["utility_birefnet_remove_background"] },
  { id: "mejorarVideo", icono: "pantalla", archivo: true, etiquetas: ["Video Upscale"], recetas: ["utility_seedvr2_3b_int8_upscale_video"] },
  { id: "videoFluido", icono: "onda", archivo: true, etiquetas: ["Frame Interpolation"], recetas: ["utility_video_frame_interpolation"] },
  { id: "musica", enlace: "/audio", icono: "/audio", etiquetas: ["Text to Music", "Music", "Text to Audio"], recetas: ["audio_ace_step_1_5_checkpoint"] },
  { id: "foto3d", icono: "/foto-a-3d", archivo: true, etiquetas: ["Image to 3D"], recetas: ["3d_pixal3d_trellis2_image_to_model", "3d_hunyuan3d-v2.1"], enlace: "/foto-a-3d" },
];

interface RecetaV { id: string; categoria: string; tipo: string; etiquetas: string[]; entradas: number; tamano: number; local: boolean; bloqueo: string | null; aviso: string | null; comunidad: boolean; lista?: boolean; uso: number }

/** Si una receta sirve para un objetivo (función pura). Cambiar una foto no incluye las que editan un video. */
export function sirvePara(w: Pick<RecetaV, "id" | "categoria" | "tipo" | "etiquetas" | "entradas">, id: string): boolean {
  const o = OBJETIVOS.find((x) => x.id === id);
  if (!o) return false;
  if (o.recetas?.includes(w.id)) return true;
  if (id === "cambiarFoto" && seccionReceta(w) !== "imagen") return false;
  return !!o.archivo === w.entradas > 0 && o.etiquetas.some((e) => w.etiquetas.includes(e));
}

/**
 * Hasta cuánto pesan los modelos de una receta que termina en una PC con 32 GB de memoria y 16 GB de tarjeta. Las
 * más pesadas (Wan 2.2 14B, LTX-2) agotan la memoria y se cierran a la mitad (docs/DECISIONES.md §104).
 */
export const CABE = 24e9;
export const muyPesada = (w: { local: boolean; tamano: number }) => w.local && w.tamano > CABE;
/** Lo que se ofrece de entrada: corre en esta PC, cabe y no tiene peros. */
export const recomendable = (w: Pick<RecetaV, "local" | "tamano" | "bloqueo" | "aviso">) => w.local && !w.bloqueo && !w.aviso && !muyPesada(w);

/**
 * De la que más conviene a la que menos (función pura, para `sort`): primero las que funcionan aquí, después las
 * elegidas para ese objetivo, las que no piden permisos, las ya descargadas, las que piden un solo archivo y las más usadas.
 */
export function compararRecetas(objetivo?: string) {
  const elegidas = OBJETIVOS.filter((o) => !objetivo || o.id === objetivo).flatMap((o) => o.recetas ?? []);
  // Sin objetivo, las elegidas van juntas y entre ellas mandan las otras razones.
  const puesto = (w: RecetaV) => { const i = elegidas.indexOf(w.id); return i < 0 ? elegidas.length : objetivo ? i : 0; };
  const razones = (w: RecetaV) => [+!!w.bloqueo, +!!w.aviso, +muyPesada(w), puesto(w), +w.comunidad, +!w.lista, +(w.entradas > 1), -w.uso];
  return (a: RecetaV, b: RecetaV) => {
    const [x, y] = [razones(a), razones(b)];
    const i = x.findIndex((n, k) => n !== y[k]);
    return i < 0 ? 0 : x[i]! - y[i]!;
  };
}

export const SECCIONES_RECETA = ["imagen", "nuevo", "audio", "fondo", "modelos-3d"] as const;
export type SeccionReceta = typeof SECCIONES_RECETA[number];
type Receta = { id: string; categoria?: string; tipo?: string };

/** La misma decisión para el enlace, el trabajo en curso y el historial.
 * Las recetas antiguas pueden haber desaparecido del catálogo. */
export function seccionReceta(w: Receta, salidas: { tipo: string; archivo: string }[] = []): SeccionReceta {
  const objetivo = OBJETIVOS.find(o => o.recetas?.includes(w.id))?.id;
  if (objetivo === "quitarFondo") return "fondo";
  if (objetivo === "musica") return "audio";
  if (objetivo === "animarFoto" || objetivo === "mejorarVideo" || objetivo === "videoFluido") return "nuevo";
  if (objetivo === "foto3d") return "modelos-3d";
  if (objetivo) return "imagen";
  if (w.categoria === "3D" || w.tipo === "3d" || /^(3d|model_3d)[_-]/i.test(w.id)) return "modelos-3d";
  if (w.categoria === "Audio y música" || w.tipo === "audio" || /^audio[_-]/i.test(w.id)) return "audio";
  if (w.categoria === "Video" || w.categoria === "Herramientas de video" || w.tipo === "video" || /(^video[_-]|frame[_-]interpolation|[_-]video$)/i.test(w.id)) return "nuevo";
  if (!w.categoria) {
    if (salidas.some(s => /\.(glb|gltf|obj)$/i.test(s.archivo))) return "modelos-3d";
    if (salidas.some(s => s.tipo === "video")) return "nuevo";
    if (salidas.some(s => s.tipo === "audio")) return "audio";
  }
  return "imagen";
}

export function abrirReceta(w: Receta, destino: { proyecto?: string; escena?: string }, objetivo?: string | null) {
  const q = new URLSearchParams({ receta: w.id });
  if (objetivo) q.set("objetivo", objetivo);
  if (destino.proyecto && destino.escena) {
    q.set("proyecto", destino.proyecto);
    q.set("escena", destino.escena);
  }
  return `/${seccionReceta(w)}?${q}`;
}
