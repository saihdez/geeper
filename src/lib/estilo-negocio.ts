import { VIDEO_LIBRE } from "@/lib/video-libre";
/**
 * El estilo de canal de cada negocio («mi-negocio» y «mi-negocio-<id>»): nombre, color, logo, frase final,
 * voz y música. Es el que viene puesto al crear un video. Se crea la primera vez que hace falta y, al cambiar
 * ese negocio, se actualiza sólo lo que cambió (lo demás que la persona ajuste en su estilo se queda). Al
 * revés también: los colores, el logo y la letra que se cambian en el estilo vuelven al negocio.
 * Sólo servidor.
 */
import fs from "node:fs";
import path from "node:path";
import { LICENCIA_LIBRE, PREFIJO_LIBRE } from "./animos-musica";
import { hacerLegible } from "./colores-marca";
import { db } from "./db";
import { logoDeMarcaWeb } from "./marca-web";
import type { Imagen } from "./memoria";
import { cambiarMemoria, memoriaDe } from "./memoria-disco";
import { negocioActivo, type Negocio } from "./negocios";
import type { PerfilNegocio } from "./perfil";
import { cambiarNegocios, leerNegocios } from "./perfil-disco";
import { DatosPlantilla } from "./plantillas-esquema";
import { cierreCon, ESTILO_INICIAL, ESTILO_NEGOCIO, esEstiloDeNegocio, slugEstilo, tieneEstiloPropio, valoresPara } from "./presets";
import { dirDatos } from "./rutas";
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
    descripcion: "Con los datos de tu perfil.",
    marca: { texto: nombre, logo },
    colores: hacerLegible({ ...base.colores, acento1: color, ...(perfil.colores?.secundario ? { acento2: perfil.colores.secundario } : {}) }),
    tipografia: { ...base.tipografia, ...(imagen?.titulos ? { titulos: imagen.titulos } : {}), ...(imagen?.texto ? { texto: imagen.texto } : {}) },
    cta,
    tarjetaFinal: cierreCon(nombre, base.tarjetaFinal),
    voz: { ...base.voz, motor: "mpt", voz, idioma },
    mpt: { ...base.mpt, voice_name: voz, video_language: IDIOMA_MPT[idioma] ?? "es-ES" },
    musica: { volumen: 0.14, ducking: true, carpeta: `${PREFIJO_LIBRE}${animoMusica}`, licencia: LICENCIA_LIBRE },
  });
}

/** `base` con sólo lo que va de `antes` a `despues`: lo ajustado a mano en el estilo no se pierde. */
export function soloLoQueCambio<T>(base: T, antes: T, despues: T): T {
  if (JSON.stringify(antes) === JSON.stringify(despues)) return base;
  const objeto = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
  if (!objeto(base) || !objeto(antes) || !objeto(despues)) return despues;
  return Object.fromEntries(Object.keys(despues).map((k) => [k, soloLoQueCambio(base[k], antes[k], despues[k])])) as T;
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

/** Estilo → negocio: de quién es un video de antes de guardar su negocio. */
export async function negocioPorEstilo(): Promise<Map<string, string>> {
  const dueno = await duenoEstilo();
  return new Map(leerNegocios().negocios.map((n) => [slugEstilo(n.id, dueno), n.id]));
}

/** El slug del negocio en uso (lo que traen puesto los formularios). undefined sin negocios. */
export async function slugEnUso(): Promise<string | undefined> {
  const activo = negocioActivo(leerNegocios());
  return activo ? slugDeNegocio(activo.id) : undefined;
}

/**
 * Crea el estilo del negocio si falta; con `antes`, lo actualiza si cambió algo de él. Sólo toca el de
 * ese negocio: cambiar de negocio no reescribe ningún estilo. Sin nombre, colores ni logo propios, nada.
 */
export async function sincronizarEstiloNegocio(
  negocio: Negocio | null = negocioActivo(leerNegocios()),
  /** `imagenAntes`: al cambiar la letra, para volver a la de siempre si la quitó. */
  op: { antes?: PerfilNegocio | null; imagenAntes?: Imagen } = {},
): Promise<void> {
  if (!negocio || !tieneEstiloPropio(negocio)) return;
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
  const nuevos = datosDeNegocio(negocio, base, imagen);
  const datos = fila ? soloLoQueCambio(base, datosDeNegocio(antes ?? negocio, base, op.imagenAntes ?? imagen), nuevos) : nuevos;
  await db.plantilla.upsert({ where: { slug }, create: { slug, nombre: negocio.nombre, datos }, update: { nombre: negocio.nombre, datos } });
}

const HEX = /^#[0-9a-f]{6}$/i;

/** El logo como lo guarda un negocio: relativo y en `marcas-web/`, de donde lo toman las webs y los estilos. */
function logoParaNegocio(abs: string): string {
  const rel = path.join("marcas-web", path.basename(abs));
  const destino = path.join(dirDatos(), rel);
  if (path.resolve(abs) !== destino) {
    fs.mkdirSync(path.dirname(destino), { recursive: true });
    fs.copyFileSync(abs, destino);
  }
  return rel;
}

/** Lo que se cambió a mano en el estilo de un negocio, de vuelta en el negocio: su imagen es una sola. */
export async function llevarEstiloAlNegocio(slug: string, antes: DatosPlantilla, despues: DatosPlantilla): Promise<void> {
  const negocio = esEstiloDeNegocio(slug) ? (await estilosDeNegocios()).get(slug) : undefined;
  if (!negocio) return;
  const cambios: Partial<Negocio> = {};
  const { acento1, acento2 } = despues.colores;
  const otro1 = acento1 !== antes.colores.acento1 && HEX.test(acento1);
  const otro2 = acento2 !== antes.colores.acento2 && HEX.test(acento2);
  if (otro1 || otro2) {
    const principal = otro1 ? acento1 : (negocio.colores?.principal ?? (HEX.test(acento1) ? acento1 : undefined));
    if (principal) cambios.colores = { principal, secundario: otro2 ? acento2 : negocio.colores?.secundario };
  }
  if (despues.marca.logo !== antes.marca.logo) cambios.logo = despues.marca.logo ? logoParaNegocio(despues.marca.logo) : undefined;
  if (Object.keys(cambios).length) cambiarNegocios({ accion: "guardar", id: negocio.id, datos: { ...negocio, ...cambios } });
  const letra: Imagen = {};
  if (despues.tipografia.titulos !== antes.tipografia.titulos) letra.titulos = despues.tipografia.titulos;
  if (despues.tipografia.texto !== antes.tipografia.texto) letra.texto = despues.tipografia.texto;
  if (letra.titulos || letra.texto) await cambiarMemoria(negocio.id, (m) => ({ ...m, imagen: { ...m.imagen, ...letra } }));
}

/** El negocio de cada estilo de negocio (por su slug). */
export async function estilosDeNegocios(): Promise<Map<string, Negocio>> {
  const dueno = await duenoEstilo();
  return new Map(leerNegocios().negocios.map((n) => [slugEstilo(n.id, dueno), n]));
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
  if (slug === VIDEO_LIBRE) return null;
  const lista = leerNegocios();
  const activo = negocioActivo(lista);
  if (!slug || !esEstiloDeNegocio(slug)) return activo;
  const dueno = await duenoEstilo();
  if (activo && slugEstilo(activo.id, dueno) === slug) return activo;
  return lista.negocios.find((n) => slugEstilo(n.id, dueno) === slug) ?? (slug === ESTILO_NEGOCIO && !dueno ? activo : null);
}

/** Lo que es de la identidad en un estilo; el nombre, el logo, la frase final, la voz y la música son de la marca. */
const conIdentidad = (d: DatosPlantilla, de: DatosPlantilla): DatosPlantilla => ({ ...d, colores: de.colores, tipografia: de.tipografia, portada: { ...d.portada, estilo: de.portada.estilo }, color: de.color });

/**
 * Pone al día las marcas que trabajan con la identidad de otra: copia colores, letra y diseño a su estilo y a
 * sus datos, de donde los toman videos, webs, anuncios e invitaciones. Se llama después de cualquier cambio.
 */
export async function repartirIdentidades(): Promise<void> {
  const lista = leerNegocios();
  for (const n of lista.negocios) {
    if (!n.identidad) continue;
    const deMarca = lista.negocios.find((x) => x.id === n.identidad);
    if (deMarca) await sincronizarEstiloNegocio(deMarca);
    await sincronizarEstiloNegocio(n);
    const origen = await db.plantilla.findUnique({ where: { slug: deMarca ? await slugDeNegocio(deMarca.id) : n.identidad } });
    const slug = await slugDeNegocio(n.id);
    const suya = await db.plantilla.findUnique({ where: { slug } });
    if (!origen || !suya) continue;
    const de = DatosPlantilla.parse(origen.datos);
    const antes = DatosPlantilla.parse(suya.datos);
    const datos = conIdentidad(antes, de);
    if (JSON.stringify(datos) !== JSON.stringify(antes)) await db.plantilla.update({ where: { slug }, data: { datos } });
    const { acento1, acento2 } = de.colores;
    const colores = deMarca ? deMarca.colores : HEX.test(acento1) ? { principal: acento1, secundario: HEX.test(acento2) ? acento2 : undefined } : undefined;
    if (colores && JSON.stringify(colores) !== JSON.stringify(n.colores)) cambiarNegocios({ accion: "guardar", id: n.id, datos: { ...n, colores } });
    const imagen: Imagen = { titulos: de.tipografia.titulos, texto: de.tipografia.texto };
    const suyaImagen = memoriaDe(n.id).imagen;
    if (suyaImagen?.titulos !== imagen.titulos || suyaImagen?.texto !== imagen.texto) await cambiarMemoria(n.id, (m) => ({ ...m, imagen: { ...m.imagen, ...imagen } }));
  }
}
