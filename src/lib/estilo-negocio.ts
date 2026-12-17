/**
 * El estilo de canal de cada negocio («mi-negocio» y «mi-negocio-<id>»): nombre, color, logo, frase final,
 * voz y música. Es el que viene puesto al crear un video. Se crea la primera vez que hace falta y, al cambiar
 * ese negocio, se actualizan sólo esos datos (lo demás que la persona ajuste en «Tu estilo» se queda).
 * Sólo servidor.
 */
import { LICENCIA_LIBRE, PREFIJO_LIBRE } from "./animos-musica";
import { hacerLegible } from "./colores-marca";
import { db } from "./db";
import { logoDeMarcaWeb } from "./marca-web";
import type { Imagen } from "./memoria";
import { memoriaDe } from "./memoria-disco";
import { negocioActivo, type Negocio } from "./negocios";
import type { PerfilNegocio } from "./perfil";
import { leerNegocios } from "./perfil-disco";
import { DatosPlantilla } from "./plantillas-esquema";
import { ESTILO_INICIAL, ESTILO_NEGOCIO, esEstiloDeNegocio, slugEstilo, tieneNombrePropio, valoresPara } from "./presets";
import { KOKORO } from "./voces-kokoro";

const IDIOMA_MPT: Record<string, string> = { es: "es-ES", en: "en-US", pt: "pt-BR" };
/** Lo que, si cambia en el perfil, se vuelve a escribir en el estilo. */
const DEL_PERFIL = ["nombre", "preset", "enlace", "colores", "logo", "voz", "idioma"] as const;

/** Sin segundo color ni letra elegidos, quedan los del estilo de partida. */
export function datosDeNegocio(perfil: PerfilNegocio, base: DatosPlantilla, imagen?: Imagen): DatosPlantilla {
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
    colores: hacerLegible({ ...base.colores, acento1: color, ...(perfil.colores?.secundario ? { acento2: perfil.colores.secundario } : {}) }),
    tipografia: { ...base.tipografia, ...(imagen?.titulos ? { titulos: imagen.titulos } : {}), ...(imagen?.texto ? { texto: imagen.texto } : {}) },
    cta,
    tarjetaFinal: { ...base.tarjetaFinal, titulo: nombre },
    voz: { ...base.voz, motor: "mpt", voz, idioma },
    mpt: { ...base.mpt, voice_name: voz, video_language: IDIOMA_MPT[idioma] ?? "es-ES" },
    musica: { volumen: 0.14, ducking: true, carpeta: `${PREFIJO_LIBRE}${animoMusica}`, licencia: LICENCIA_LIBRE },
  });
}

const CLAVE_DUENO = "estilo-negocio-dueno";

/**
 * El negocio que se queda con `mi-negocio`: el que estaba en uso la primera vez. Se pide antes de
 * cambiar de negocio, para que no se lo lleve el recién elegido. null mientras no haya ninguno.
 */
export async function duenoEstilo(): Promise<string | null> {
  const fila = await db.sistema.findUnique({ where: { clave: CLAVE_DUENO } });
  if (fila) return fila.valor;
  const activo = negocioActivo(leerNegocios());
  if (!activo) return null;
  return (await db.sistema.upsert({ where: { clave: CLAVE_DUENO }, create: { clave: CLAVE_DUENO, valor: activo.id }, update: {} })).valor;
}

export async function slugDeNegocio(id: string): Promise<string> {
  return slugEstilo(id, await duenoEstilo());
}

/** El slug del negocio en uso (lo que traen puesto los formularios). undefined sin negocios. */
export async function slugEnUso(): Promise<string | undefined> {
  const activo = negocioActivo(leerNegocios());
  return activo ? slugDeNegocio(activo.id) : undefined;
}

/**
 * Crea el estilo del negocio si falta; con `antes`, lo actualiza si cambió algo de él. Sólo toca el de
 * ese negocio: cambiar de negocio no reescribe ningún estilo. Sin nombre propio, nada.
 */
export async function sincronizarEstiloNegocio(
  negocio: Negocio | null = negocioActivo(leerNegocios()),
  /** `imagenAntes`: al cambiar la letra, para volver a la de siempre si la quitó. */
  op: { antes?: PerfilNegocio | null; imagenAntes?: Imagen } = {},
): Promise<void> {
  if (!negocio || !tieneNombrePropio(negocio)) return;
  const slug = await slugDeNegocio(negocio.id);
  const fila = await db.plantilla.findUnique({ where: { slug } });
  const antes = op.antes;
  const cambio = op.imagenAntes !== undefined || (antes !== undefined && DEL_PERFIL.some((k) => JSON.stringify(antes?.[k]) !== JSON.stringify(negocio[k])));
  if (fila && !cambio) return;
  const origen = fila ?? (await db.plantilla.findUnique({ where: { slug: ESTILO_INICIAL } }));
  if (!origen) return;
  const base = DatosPlantilla.parse(origen.datos);
  // Si quitó el logo, también sale del estilo.
  if (antes?.logo && !negocio.logo) base.marca.logo = null;
  const imagen = memoriaDe(negocio.id).imagen;
  if (op.imagenAntes?.titulos && !imagen?.titulos) base.tipografia.titulos = "Inter";
  if (op.imagenAntes?.texto && !imagen?.texto) base.tipografia.texto = "Inter";
  const datos = datosDeNegocio(negocio, base, imagen);
  await db.plantilla.upsert({ where: { slug }, create: { slug, nombre: negocio.nombre, datos }, update: { nombre: negocio.nombre, datos } });
}

/** Antes de usar un estilo de negocio que todavía no existe, se arma con los datos de su negocio. */
export async function asegurarEstiloDeSlug(slug: string): Promise<void> {
  const dueno = await duenoEstilo();
  const lista = leerNegocios();
  const activo = negocioActivo(lista);
  const negocio = activo && slugEstilo(activo.id, dueno) === slug ? activo : lista.negocios.find((n) => slugEstilo(n.id, dueno) === slug);
  if (negocio) await sincronizarEstiloNegocio(negocio);
}

/**
 * De qué negocio es un video, por su estilo. Con un estilo que no es de un negocio, el que está en uso;
 * null si el estilo es de un negocio que ya se borró (no se le ponen los datos de otro).
 */
export async function negocioDeEstilo(slug?: string | null): Promise<Negocio | null> {
  const lista = leerNegocios();
  const activo = negocioActivo(lista);
  if (!slug || !esEstiloDeNegocio(slug)) return activo;
  const dueno = await duenoEstilo();
  if (activo && slugEstilo(activo.id, dueno) === slug) return activo;
  return lista.negocios.find((n) => slugEstilo(n.id, dueno) === slug) ?? (slug === ESTILO_NEGOCIO && !dueno ? activo : null);
}
