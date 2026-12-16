/**
 * Lo del negocio que se suma a un pedido sobre un video ya armado. Manda el negocio del estilo del video,
 * no el que esté en uso. No se suma nada si el video es un clip de otra persona ni si ya tiene la ficha
 * de un producto de Dimerso (ahí sólo se afirma lo de la ficha).
 */
import path from "node:path";
import { leerFichaEnCache } from "./consola-dimerso/contenido-cliente";
import { vinculosDesdeLaBase } from "./consola-dimerso/producto";
import { db } from "./db";
import { negocioDeEstilo } from "./estilo-negocio";
import type { ContextoNegocio, ParaQue } from "./memoria";
import { contextoNegocio, memoriaDe } from "./memoria-disco";
import type { Negocio } from "./negocios";

export async function contextoDeVideo(proyectoId: string, para: ParaQue): Promise<{ negocio: Negocio | null; contexto: ContextoNegocio | null }> {
  const fila = await db.proyecto.findUniqueOrThrow({ where: { id: proyectoId }, select: { plantilla: true, versionActual: true } });
  const negocio = await negocioDeEstilo(fila.plantilla);
  const nada = { negocio, contexto: null };
  if (fila.versionActual > 0) {
    const v = await db.version.findUnique({ where: { proyectoId_numero: { proyectoId, numero: fila.versionActual } }, select: { json: true } });
    const clip = (v?.json ? (JSON.parse(v.json) as { origen?: { clip?: { canal?: unknown; credito?: unknown } } }) : null)?.origen?.clip;
    if (clip?.canal || clip?.credito) return nada;
  }
  const producto = (await vinculosDesdeLaBase().catch(() => null))?.get(proyectoId)?.producto ?? null;
  if (producto && (await leerFichaEnCache(producto))) return nada;
  return { negocio, contexto: contextoNegocio(negocio, para) };
}

/** «Palabras que se escriben así» del negocio de un video (por su estilo). Nunca van a la nube. */
export async function palabrasDeEstilo(plantilla: string | null | undefined): Promise<string[]> {
  const negocio = await negocioDeEstilo(plantilla);
  return negocio ? (memoriaDe(negocio.id).palabras ?? []) : [];
}

/** Lo mismo a partir de la carpeta del video; sin base o sin proyecto, ninguna. */
export async function glosarioDeCarpeta(dir: string): Promise<string> {
  try {
    const fila = await db.proyecto.findUnique({ where: { slug: path.basename(dir) }, select: { plantilla: true } });
    return fila ? (await palabrasDeEstilo(fila.plantilla)).join(", ") : "";
  } catch {
    return "";
  }
}
