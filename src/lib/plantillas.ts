import { VIDEO_LIBRE } from "@/lib/video-libre";
/** Plantillas de canal: datos (colores, tipografía, logo, CTA, tarjeta final, voz), no código. */
import { COLOR_POR_DEFECTO } from "./looks";
import { DatosPlantilla } from "./plantillas-esquema";
import { esEstiloDeNegocio } from "./presets";

export { DatosPlantilla };

export const PLANTILLAS_INICIALES: { slug: string; nombre: string; datos: DatosPlantilla }[] = [
  {
    slug: "gta-vi-shorts",
    nombre: "GTA VI Shorts",
    datos: {
      descripcion: "La del canal actual: rosa y naranja, karaoke amarillo. Sin material de Rockstar.",
      marca: { texto: "GTA VI Shorts", logo: null },
      colores: {
        tinta: "#ffffff",
        activa: "#ffd23f",
        acento1: "#ff3d81",
        acento2: "#ffb347",
        fondoPastilla: "rgba(8, 8, 18, 0.62)",
        fondoCierre: "rgba(0, 0, 0, 0.72)",
      },
      tipografia: { titulos: "Archivo Black", texto: "Montserrat", pesoTexto: 800 },
      cta: "Suscríbete para más",
      tarjetaFinal: { titulo: "GTA VI Shorts", duracion: 2.8 },
      voz: { motor: "mpt", voz: "kokoro:ef_dora", velocidad: 0.85, idioma: "es" },
      mpt: {
        video_language: "es-ES",
        voice_name: "kokoro:ef_dora",
        video_source: "openai_image",
        video_clip_duration: 6,
        voice_rate: 0.85,
        paragraph_number: 1,
        video_script_prompt: "",
      },
      musica: {
        volumen: 0.16,
        ducking: true,
        carpeta: `${process.env.HOME}/dev/MoneyPrinterTurbo/resource/songs`,
        licencia: "desconocida: resource/songs de MPT (su README dice que viene de YouTube)",
      },
      mostrar: [{ de: "GTA seis", a: "GTA VI" }],
      portada: { plantillas: {}, segundo: null, estilo: "abajo" },
      color: COLOR_POR_DEFECTO,
    },
  },
  {
    slug: "dimerso",
    nombre: "Dimerso",
    datos: {
      descripcion: "Neutra, para videos de Farol y de los otros productos de Dimerso.",
      marca: { texto: "Dimerso", logo: null },
      colores: {
        tinta: "#f8fafc",
        activa: "#7dd3fc",
        acento1: "#e2e8f0",
        acento2: "#94a3b8",
        fondoPastilla: "rgba(15, 23, 42, 0.66)",
        fondoCierre: "rgba(15, 23, 42, 0.86)",
      },
      tipografia: { titulos: "Inter", texto: "Inter", pesoTexto: 800 },
      cta: "Síguenos para más",
      tarjetaFinal: { titulo: "Dimerso", duracion: 2.8 },
      voz: { motor: "mpt", voz: "kokoro:ef_dora", velocidad: 0.85, idioma: "es" },
      mpt: {
        video_language: "es-ES",
        voice_name: "kokoro:ef_dora",
        video_source: "openai_image",
        video_clip_duration: 6,
        voice_rate: 0.85,
        paragraph_number: 1,
        video_script_prompt: "",
      },
      musica: { volumen: 0.12, ducking: true, carpeta: null, licencia: "sin música" },
      mostrar: [],
      portada: { plantillas: {}, segundo: null, estilo: "abajo" },
      color: COLOR_POR_DEFECTO,
    },
  },
];

export async function obtenerPlantilla(slug: string): Promise<{ slug: string; nombre: string; datos: DatosPlantilla }> {
  if (slug === VIDEO_LIBRE) {
    // Valores de fábrica, independientes de las identidades guardadas o eliminadas.
    const base = PLANTILLAS_INICIALES.find(p => p.slug === "dimerso")!.datos;
    const datos = DatosPlantilla.parse({
      ...base, descripcion: "Video libre", marca: { texto: "", logo: null },
      mpt: { ...base.mpt, video_script_prompt: "Sigue la idea y el tono pedidos. Evita añadir marcas, publicidad o llamadas a la acción que nadie pidió." },
      musica: { ...base.musica, carpeta: "ninguna", volumen: 0 },
      cta: "", tarjetaFinal: { titulo: "", duracion: 0 },
    });
    return { slug, nombre: "Sin marca", datos };
  }
  const { db } = await import("./db");
  // El estilo de un negocio se hace la primera vez que se usa.
  if (esEstiloDeNegocio(slug)) await (await import("./estilo-negocio")).asegurarEstiloDeSlug(slug);
  const fila = await db.plantilla.findUnique({ where: { slug } });
  if (!fila) throw new Error(`No existe la plantilla «${slug}»`);
  return { slug: fila.slug, nombre: fila.nombre, datos: DatosPlantilla.parse(fila.datos) };
}
