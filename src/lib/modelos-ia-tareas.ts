/**
 * Qué se genera con IA en Geeper y con qué modelo. Sin dependencias: lo usan la pantalla y el servidor.
 * `texto`: se puede elegir entre la IA local y Nemotron. `claude`: el asistente de programas.
 * `fijo`: sólo hay un modelo instalado para eso; el selector lo muestra.
 * `imagen`: «Automático» (`nombre`) o uno de los modelos de imagen de Wan2GP (modelos-imagen.ts).
 */
export const TAREAS_IA = {
  guion: { tipo: "texto", nube: true },
  "imagen-video": { tipo: "imagen", nombre: "Automático: Z-Image Turbo (rápida, la de siempre)" },
  ganchos: { tipo: "texto", nube: true },
  "segunda-mirada": { tipo: "texto", nube: true },
  "ideas-tema": { tipo: "texto", nube: true },
  "ideas-3d": { tipo: "texto", nube: true },
  titulos: { tipo: "texto", nube: true },
  publicacion: { tipo: "texto", nube: true },
  traducir: { tipo: "texto", nube: false },
  asistente: { tipo: "texto", nube: true },
  // Lleva nombres de personas: nunca sale de la PC (DECISIONES §38).
  invitacion: { tipo: "texto", nube: false },
  programas: { tipo: "texto", nube: true },
  webs: { tipo: "texto", nube: true },
  anuncios: { tipo: "texto", nube: true },
  lanzamiento: { tipo: "texto", nube: true },
  // Sólo llama.cpp (descripción a escena y director 3D).
  escenas: { tipo: "texto", nube: false, soloGguf: true },
  "programa-chat": { tipo: "claude", nube: true },
  // Al retocar siempre va Qwen Image Edit: lo elegido es para crear una imagen nueva.
  "imagen-escena": { tipo: "imagen", nombre: "Automático: Z-Image Turbo (rápida, la de siempre)" },
  // El retrato desde una descripción se puede dibujar con un modelo más realista; desde una foto siempre Qwen Edit.
  retrato: { tipo: "imagen", nombre: "Automático: Z-Image Turbo (rápida, la de siempre)" },
  "invitacion-foto": { tipo: "fijo", nombre: "Z-Image Turbo" },
  "invitacion-qr": { tipo: "fijo", nombre: "DreamShaper 8 + QR Code Monster" },
  presentador: { tipo: "fijo", nombre: "InfiniteTalk · LongCat Avatar · Vidu S3 Avatar (se elige en «Motor»)" },
  musica: { tipo: "fijo", nombre: "ACE-Step 1.5 Turbo" },
  efectos: { tipo: "fijo", nombre: "MOSS-SoundEffect 2.0" },
  persona: { tipo: "fijo", nombre: "Wan 2.2 Animate" },
  camara: { tipo: "fijo", nombre: "ReCamMaster" },
  "segunda-pasada": { tipo: "fijo", nombre: "Wan 2.2 I2V 14B + Lightning (video a video)" },
  "editar-palabras": { tipo: "fijo", nombre: "Vidu S3 Editing Mini (NVFP4)" },
  "voz-disenada": { tipo: "fijo", nombre: "VoxCPM2" },
} as const;
export type TareaIa = keyof typeof TAREAS_IA;

export const esTareaIa = (t: string): t is TareaIa => Object.hasOwn(TAREAS_IA, t);

export interface OpcionModelo {
  id: string;
  nombre: string;
  /** Para qué sirve (la lista se agrupa por esto, del más eficiente al menos dentro de cada grupo). */
  grupo?: string;
}
