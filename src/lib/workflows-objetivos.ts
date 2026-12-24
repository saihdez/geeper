/**
 * «¿Qué quieres hacer?» de Workflows: cada objetivo con la receta que mejor va en una tarjeta de 16 GB (la primera
 * de la lista que esté en el catálogo) o la sección de Geeper que ya lo resuelve. Textos: «workflows.objetivo.<id>».
 */
export const OBJETIVOS: { id: string; icono: string; recetas?: string[]; enlace?: string }[] = [
  { id: "imagen", icono: "🖼️", recetas: ["image_z_image_turbo", "image_z_image_turbo_int8"] },
  { id: "cambiarFoto", icono: "🪄", recetas: ["image_flux2_klein_image_edit_4b_distilled", "image_moss_image_edit"] },
  { id: "animarFoto", icono: "🎞️", recetas: ["video_wan2_2_5B_ti2v"] },
  { id: "accion", icono: "🎬", enlace: "/nuevo?modo=accion" },
  { id: "mejorarFoto", icono: "🔍", recetas: ["utility_seedvr2_3b_int8_upscale_image"] },
  { id: "quitarFondo", icono: "✂️", recetas: ["utility_birefnet_remove_background"] },
  { id: "mejorarVideo", icono: "📺", recetas: ["utility_seedvr2_3b_int8_upscale_video"] },
  { id: "videoFluido", icono: "🌊", recetas: ["utility_video_frame_interpolation"] },
  { id: "musica", icono: "🎵", recetas: ["audio_ace_step_1_5_checkpoint"] },
  { id: "foto3d", icono: "🧊", enlace: "/foto-a-3d" },
];

/** La receta de un objetivo en este catálogo (función pura); null si no hay ninguna que se pueda usar. */
export function recetaDeObjetivo<T extends { id: string; bloqueo?: unknown }>(lista: T[], id: string): T | null {
  for (const r of OBJETIVOS.find((o) => o.id === id)?.recetas ?? []) {
    const w = lista.find((x) => x.id === r && !x.bloqueo);
    if (w) return w;
  }
  return null;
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

export function abrirReceta(w: Receta, destino: { proyecto?: string; escena?: string }, objetivo?: string) {
  const q = new URLSearchParams({ receta: w.id });
  if (objetivo) q.set("objetivo", objetivo);
  if (destino.proyecto && destino.escena) {
    q.set("proyecto", destino.proyecto);
    q.set("escena", destino.escena);
  }
  return `/${seccionReceta(w)}?${q}`;
}
