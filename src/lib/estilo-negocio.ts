/**
 * El estilo de canal «mi-negocio», hecho con «Tu negocio»: nombre, color, logo, frase final, voz y música.
 * Es el que viene puesto al crear un video. Se crea la primera vez que hace falta y, al cambiar el perfil,
 * se actualizan sólo esos datos (lo demás que la persona ajuste en «Tu estilo» se queda). Sólo servidor.
 */
import { LICENCIA_LIBRE, PREFIJO_LIBRE } from "./animos-musica";
import { hacerLegible } from "./colores-marca";
import { db } from "./db";
import { logoDeMarcaWeb } from "./marca-web";
import type { PerfilNegocio } from "./perfil";
import { leerPerfil } from "./perfil-disco";
import { DatosPlantilla } from "./plantillas";
import { ESTILO_INICIAL, ESTILO_NEGOCIO, tieneNombrePropio, valoresPara } from "./presets";
import { KOKORO } from "./voces-kokoro";

const IDIOMA_MPT: Record<string, string> = { es: "es-ES", en: "en-US", pt: "pt-BR" };
/** Lo que, si cambia en el perfil, se vuelve a escribir en el estilo. */
const DEL_PERFIL = ["nombre", "preset", "enlace", "colores", "logo", "voz", "idioma"] as const;

export function datosDeNegocio(perfil: PerfilNegocio, base: DatosPlantilla): DatosPlantilla {
  const { nombre, color, cta } = valoresPara(perfil, "estilo");
  const { voz: preferida, animoMusica } = valoresPara(perfil, "nuevo-video");
  const idioma = KOKORO[perfil.idioma] ? perfil.idioma : "es";
  // Una voz de otro idioma (la del tipo de negocio es en español) no sirve: la primera del idioma elegido.
  const voz = `kokoro:${KOKORO[idioma]!.some((v) => v.voz === preferida) ? preferida : KOKORO[idioma]![0]!.voz}`;
  let logo = base.marca.logo;
  try {
    if (perfil.logo) logo = logoDeMarcaWeb(perfil.logo);
  } catch {
    // El archivo ya no está: queda el nombre en texto.
  }
  return DatosPlantilla.parse({
    ...base,
    descripcion: "Con los datos de «Tu negocio».",
    marca: { texto: nombre, logo },
    colores: hacerLegible({ ...base.colores, acento1: color }),
    cta,
    tarjetaFinal: { ...base.tarjetaFinal, titulo: nombre },
    voz: { ...base.voz, motor: "mpt", voz, idioma },
    mpt: { ...base.mpt, voice_name: voz, video_language: IDIOMA_MPT[idioma] ?? "es-ES" },
    musica: { volumen: 0.14, ducking: true, carpeta: `${PREFIJO_LIBRE}${animoMusica}`, licencia: LICENCIA_LIBRE },
  });
}

/** Crea el estilo si falta; con `antes`, lo actualiza si cambió algo del negocio. Sin nombre propio, nada. */
export async function sincronizarEstiloNegocio(perfil: PerfilNegocio | null = leerPerfil(), antes?: PerfilNegocio | null): Promise<void> {
  if (!perfil || !tieneNombrePropio(perfil)) return;
  const fila = await db.plantilla.findUnique({ where: { slug: ESTILO_NEGOCIO } });
  const cambio = antes !== undefined && DEL_PERFIL.some((k) => JSON.stringify(antes?.[k]) !== JSON.stringify(perfil[k]));
  if (fila && !cambio) return;
  const origen = fila ?? (await db.plantilla.findUnique({ where: { slug: ESTILO_INICIAL } }));
  if (!origen) return;
  const datos = datosDeNegocio(perfil, DatosPlantilla.parse(origen.datos));
  await db.plantilla.upsert({
    where: { slug: ESTILO_NEGOCIO },
    create: { slug: ESTILO_NEGOCIO, nombre: perfil.nombre, datos },
    update: { nombre: perfil.nombre, datos },
  });
}
