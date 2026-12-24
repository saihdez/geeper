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
