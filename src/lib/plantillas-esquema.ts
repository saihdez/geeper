/**
 * Esquema de los datos de una plantilla de canal. Va aparte de plantillas.ts para que estilo-negocio.ts lo use sin
 * importar plantillas.ts, que a su vez carga estilo-negocio.ts para hacer el estilo de un negocio.
 */
import { z } from "zod";
import { Formato, Mostrar, Voz } from "./esquema";
import { AjustesColor, COLOR_POR_DEFECTO } from "./looks";

const Color = z.string().regex(/^(#[0-9a-fA-F]{3,8}|rgba?\([\d\s.,]+\))$/);

export const DatosPlantilla = z.object({
  descripcion: z.string(),
  marca: z.object({
    /** Texto de la marca arriba (chip). */
    texto: z.string(),
    /** Logo opcional: ruta absoluta a un PNG/SVG local. Si falta, se usa el texto. */
    logo: z.string().nullable().default(null),
  }),
  colores: z.object({
    tinta: Color,
    activa: Color,
    acento1: Color,
    acento2: Color,
    fondoPastilla: Color,
    fondoCierre: Color,
  }),
  tipografia: z.object({
    titulos: z.string(),
    texto: z.string(),
    pesoTexto: z.number().int().min(100).max(900).default(800),
  }),
  cta: z.string(),
  tarjetaFinal: z.object({ titulo: z.string(), duracion: z.union([z.literal(0), z.number().min(2).max(6)]) }),
  voz: Voz,
  /** Parámetros de MoneyPrinterTurbo para generar con esta plantilla. */
  mpt: z.object({
    video_language: z.string(),
    voice_name: z.string(),
    video_source: z.string(),
    video_clip_duration: z.number().int().min(2).max(15),
    /** Velocidad de la voz en MPT. 0,85 deja los subtítulos en ≤ 17 car./s (ver docs/DECISIONES.md). */
    voice_rate: z.number().min(0.5).max(1.5).default(0.85),
    paragraph_number: z.number().int().min(1).max(5).default(1),
    video_script_prompt: z.string().default(""),
  }),
  musica: z.object({
    volumen: z.number().min(0).max(1),
    ducking: z.boolean(),
    /**
     * Carpeta con pistas de música (se elige una por proyecto, de forma estable), «libre:<ánimo>» para la
     * música libre (audio-libre/) o «ninguna» para un estilo sin música. null = Geeper elige música libre
     * según el tema (importador.ts, elegirMusica).
     */
    carpeta: z.string().nullable(),
    /** Licencia de esa música: se copia a cada asset y el QC avisa si no está verificada. */
    licencia: z.string(),
  }),
  mostrar: z.array(Mostrar).default([]),
  /** Portada (docs/PHOTOCRAFT.md): PSD propio por formato con capas `@titulo`, `@imagen`, `@marca`…; sin PSD, la base. */
  portada: z
    .object({
      /** Ruta absoluta a un PSD (o .pcraft) por formato. */
      plantillas: z.partialRecord(Formato, z.string()).default({}),
      /** Segundo del render del que sale la imagen. null = al 30 % del video. */
      segundo: z.number().min(0).nullable().default(null),
      /** Diseño de la portada base cuando no hay PSD propio (src/servicios/portada.ts, ESTILOS_PORTADA). */
      estilo: z.enum(["abajo", "centro", "banda"]).default("abajo"),
    })
    .default({ plantillas: {}, segundo: null, estilo: "abajo" }),
  /** Look de color del canal y mejora automática de las imágenes generadas (src/lib/looks.ts). */
  color: AjustesColor.default(COLOR_POR_DEFECTO),
});
export type DatosPlantilla = z.infer<typeof DatosPlantilla>;
