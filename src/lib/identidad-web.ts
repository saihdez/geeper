/**
 * Con qué aspecto sale la web de una marca: el de su propia página; si trabaja con la identidad de otra, el de
 * esa; y si ninguna tiene página leída, los colores y la letra de sus videos. Sólo servidor.
 */
import { db } from "./db";
import { slugDeNegocio } from "./estilo-negocio";
import { leerMarketing } from "./marketing/disco";
import { cambiarMemoria, memoriaDe } from "./memoria-disco";
import { hoyIso } from "./memoria";
import type { LecturaWeb } from "./marca-web";
import type { Negocio } from "./negocios";
import { leerNegocios } from "./perfil-disco";
import { DatosPlantilla } from "./plantillas-esquema";
import { aspectoDeVideos, type Aspecto } from "./webs/aspecto";
import type { PartidaMarca } from "./webs/textos";

async function deVideos(slug: string): Promise<Aspecto | null> {
  const datos = DatosPlantilla.safeParse((await db.plantilla.findUnique({ where: { slug } }))?.datos).data;
  return datos ? aspectoDeVideos(datos) : null;
}

export async function aspectoDe(n: Negocio): Promise<{ aspecto: Aspecto; propia: boolean } | null> {
  const suya = memoriaDe(n.id).pagina;
  // Los textos de su página son suyos aunque se vea con la identidad de otra.
  if (suya?.aspecto && (!n.identidad || suya.situacion === "en_empresa")) return { aspecto: suya.aspecto, propia: true };
  const otra = n.identidad ? leerNegocios().negocios.find((x) => x.id === n.identidad) : undefined;
  const aspecto = (otra && memoriaDe(otra.id).pagina?.aspecto) ?? (await deVideos(n.identidad && !otra ? n.identidad : await slugDeNegocio(otra?.id ?? n.id)));
  return aspecto ? { aspecto, propia: false } : null;
}

export async function partidaDeMarca(id: string): Promise<PartidaMarca | null> {
  const n = leerNegocios().negocios.find((x) => x.id === id);
  const a = n && (await aspectoDe(n));
  if (!n || !a) return null;
  const ofrece = leerMarketing(id).catalogo.filter((p) => p.activo).map((p) => ({ titulo: p.nombre, texto: p.que }));
  const url = a.propia ? memoriaDe(id).pagina?.url : n.enlace?.includes("#") ? n.enlace : undefined;
  return { ...a, url: url || undefined, nombre: n.nombre, descripcion: memoriaDe(id).diferencia?.hago ?? "", ofrece };
}

/** Guarda cómo se ve la página recién leída. El color de la marca, si ya lo eligió, manda sobre el adivinado. */
export async function guardarAspecto(n: Negocio, l: LecturaWeb): Promise<void> {
  if (!l.aspecto) throw new Error("No pudimos ver cómo es la página. Comprueba que abre en tu navegador y prueba otra vez.");
  const aspecto = { ...l.aspecto, realce: n.colores?.principal ?? l.aspecto.realce };
  await cambiarMemoria(n.id, (m) => {
    if (!m.pagina || m.pagina.situacion === "no_tiene") throw new Error("Primero guarda la dirección de la página.");
    return { ...m, pagina: { ...m.pagina, aspecto, leida: hoyIso() } };
  });
}
