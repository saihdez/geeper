/** Voces fijas de Kokoro por idioma del proyecto (CPU, sin tarjeta de video); la letra inicial es el idioma. */
export const KOKORO: Record<string, { voz: string; nombre: string; detalle: string }[]> = {
  es: [
    { voz: "ef_dora", nombre: "Dora", detalle: "Mujer · la de siempre" },
    { voz: "em_alex", nombre: "Álex", detalle: "Hombre" },
    { voz: "em_santa", nombre: "Santa", detalle: "Hombre, grave" },
  ],
  en: [
    { voz: "af_heart", nombre: "Heart", detalle: "Mujer · inglés de EE. UU." },
    { voz: "af_bella", nombre: "Bella", detalle: "Mujer · inglés de EE. UU." },
    { voz: "am_michael", nombre: "Michael", detalle: "Hombre · inglés de EE. UU." },
    { voz: "bf_emma", nombre: "Emma", detalle: "Mujer · inglés británico" },
  ],
  pt: [
    { voz: "pf_dora", nombre: "Dora", detalle: "Mujer · portugués de Brasil" },
    { voz: "pm_alex", nombre: "Alex", detalle: "Hombre · portugués de Brasil" },
  ],
  fr: [{ voz: "ff_siwis", nombre: "Siwis", detalle: "Mujer · francés" }],
  it: [
    { voz: "if_sara", nombre: "Sara", detalle: "Mujer · italiano" },
    { voz: "im_nicola", nombre: "Nicola", detalle: "Hombre · italiano" },
  ],
};
