/**
 * Palabras que una persona que no sabe de video no tiene por qué ver (plan de renovación, T7). La prueba
 * tests/sin-jerga.test.ts recorre los textos de pantalla y cuenta dónde aparecen; sólo se permiten en
 * «Modo avanzado». Se buscan como palabras completas, sin distinguir mayúsculas.
 */
export const JERGA_PROHIBIDA = [
  "MPT", "MoneyPrinter", "ComfyUI", "Wan", "Blender", "workflow", "workflows", "QC", "NVENC", "OAuth",
  "CLI", "VPN", "token", "checkpoint", "ffmpeg", "worker", "GPU",
] as const;

export function patronJerga(): RegExp {
  return new RegExp(`(?<![\\p{L}\\p{N}_])(?:${JERGA_PROHIBIDA.join("|")})(?![\\p{L}\\p{N}_])`, "giu");
}

/** Las palabras de jerga que contiene un texto (sin repetir, en el orden en que salen). */
export function jergaEn(texto: string): string[] {
  return [...new Set(texto.match(patronJerga()) ?? [])];
}
