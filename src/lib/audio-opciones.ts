/** Lo de «Música y voz» que usan la página y el servidor, sin nada de Node (ver audio-estudio.ts). */
export const MAX_TEXTO_VOZ = 3000;
export const MAX_LETRA = 2000;
/** El máximo es el de ACE-Step en Geeper (`MAX_SEGUNDOS_MUSICA` de musica-ia.ts; lo comprueba una prueba). */
export const SEGUNDOS_MUSICA = { min: 15, max: 240, porDefecto: 60 } as const;

export type MotorVoz = "kokoro" | "wan2gp" | "voxcpm";

export interface OpcionVoz {
  /** «kokoro:ef_dora», «wan2gp:zonos3:Ximena_es_F_1» o «voxcpm:<id>». */
  id: string;
  nombre: string;
  detalle: string;
  idioma: string;
  motor: MotorVoz;
  /** Si espera su turno de la tarjeta de video. */
  tarjeta: boolean;
  /** Una voz tuya hecha ajustando una de estudio: cuál y con qué ajustes (ajustes-voz.ts). */
  estudio?: string;
  /** Su muestra ya hecha (ruta dentro de los datos). Las de Kokoro la preparan al escucharla. */
  muestra?: string | null;
}

const NOMBRE_IDIOMA: Record<string, string> = { es: "Español", en: "Inglés", pt: "Portugués", fr: "Francés", it: "Italiano" };
export const nombreIdioma = (i: string) => NOMBRE_IDIOMA[i] ?? i;
