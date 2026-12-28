/**
 * «Elementos» (servidor): se guardan en `<datos>/_artcraft/elementos.json`, con copia propia de sus fotos, para
 * que borrar la foto de la Biblioteca no los rompa. Los avatares no se copian aquí: se leen de su biblioteca.
 */
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { leerAvatar, listarAvatares, relativaADatos, rutaRetrato } from "@/lib/avatares";
import { ES_ELEMENTO, MAX_DETALLE_ELEMENTO, MAX_ELEMENTOS, MAX_FOTOS_ELEMENTO, MAX_NOMBRE_ELEMENTO, repartirFotos, TIPOS_ELEMENTO, type ElementoVisto, type GrupoElemento } from "@/lib/elementos";
import { listaJson } from "@/lib/lista-json";
import { anotarNegocio } from "@/lib/pertenencia";
import { correr } from "@/lib/proceso";
import { FFMPEG } from "@/lib/rutas";
import { dirMotor, ES_TOKEN, guardarMedio, leerMedio, quitarMedio, rutaArchivo } from "./artcraft-motor/medios";

const MAX_GUARDADOS = 200;
const Fotos = z.array(z.string().regex(ES_TOKEN)).min(1, "Elige al menos una foto.").max(MAX_FOTOS_ELEMENTO, `Hasta ${MAX_FOTOS_ELEMENTO} fotos.`);
const Elemento = z.object({
  id: z.string().regex(ES_ELEMENTO),
  tipo: z.enum(TIPOS_ELEMENTO),
  nombre: z.string().trim().min(1, "Ponle un nombre.").max(MAX_NOMBRE_ELEMENTO),
  detalle: z.string().trim().max(MAX_DETALLE_ELEMENTO).default(""),
  fotos: Fotos,
  creado: z.string(),
});
type Elemento = z.output<typeof Elemento>;

export const ElementoNuevo = Elemento.omit({ id: true, creado: true })
  .extend({ permiso: z.boolean().default(false) })
  .refine((e) => e.tipo !== "persona" || e.permiso, "Marca que eres tú o que tienes su permiso.");
export const IdsElementos = z.array(z.string().regex(ES_ELEMENTO)).max(MAX_ELEMENTOS, `Elige hasta ${MAX_ELEMENTOS} elementos.`);

const { leer, cambiar } = listaJson<Elemento>(() => path.join(dirMotor(), "elementos.json"), "elementos", Elemento as z.ZodType<Elemento>);

const visto = (e: Elemento): ElementoVisto => ({ id: e.id, tipo: e.tipo, nombre: e.nombre, detalle: e.detalle, fotos: e.fotos, miniatura: `/api/biblioteca/${e.fotos[0]}?miniatura`, real: e.tipo === "persona" });

/** Los guardados, del más nuevo al más viejo, y después los avatares. */
export async function listarElementos(): Promise<ElementoVisto[]> {
  const avatares = (await listarAvatares()).map((a): ElementoVisto => ({
    id: `av_${a.id}`, tipo: "persona", nombre: a.nombre, detalle: "", fotos: [], miniatura: `/api/archivos/${relativaADatos(rutaRetrato(a.id))}?v=${encodeURIComponent(a.actualizado)}`, real: a.origen === "foto",
  }));
  return [...(await leer()).sort((a, b) => b.creado.localeCompare(a.creado)).map(visto), ...avatares];
}

export async function crearElemento(datos: z.output<typeof ElementoNuevo>): Promise<ElementoVisto> {
  const medios = await Promise.all(datos.fotos.map(leerMedio));
  for (const m of medios) if (!m || m.clase !== "image" || m.quitado) throw new Error("Una de las fotos ya no está: elige otra.");
  if ((await leer()).length >= MAX_GUARDADOS) throw new Error(`Puedes guardar hasta ${MAX_GUARDADOS}: borra alguno que ya no uses.`);
  const fotos: string[] = [];
  for (const m of medios) fotos.push((await guardarMedio({ ruta: rutaArchivo(m!) }, { origen: "subido", interno: true, nombre: datos.nombre })).token);
  const e: Elemento = { id: `el_${randomBytes(8).toString("hex")}`, tipo: datos.tipo, nombre: datos.nombre, detalle: datos.detalle, fotos, creado: new Date().toISOString() };
  await cambiar((lista) => void lista.push(e));
  anotarNegocio(`elementos:${e.id}`);
  return visto(e);
}

export async function borrarElemento(id: string): Promise<void> {
  const quitado = await cambiar((lista) => {
    const i = lista.findIndex((e) => e.id === id);
    return i < 0 ? null : lista.splice(i, 1)[0]!;
  });
  if (!quitado) throw new Error("Ese elemento ya no está.");
  await Promise.all(quitado.fotos.map(quitarMedio));
}

/** Los archivos de cada elemento y qué es cada uno, repartidos para no pasar de tres fotos. */
export async function fotosDeElementos(ids: string[], op: { sinReales?: boolean; tope?: number } = {}): Promise<{ rutas: string[]; grupos: GrupoElemento[] }> {
  const guardados = await leer();
  const hallados = await Promise.all([...new Set(ids)].map(async (id): Promise<GrupoElemento & { rutas: string[]; real: boolean }> => {
    if (id.startsWith("av_")) {
      const a = await leerAvatar(id.slice(3));
      return { tipo: "persona", nombre: a.nombre, detalle: "", fotos: 0, rutas: [rutaRetrato(a.id)], real: a.origen === "foto" };
    }
    const e = guardados.find((x) => x.id === id);
    if (!e) throw new Error("Uno de los elementos ya no está: elige otro.");
    const medios = await Promise.all(e.fotos.map(leerMedio));
    return { tipo: e.tipo, nombre: e.nombre, detalle: e.detalle, fotos: 0, rutas: medios.flatMap((m) => (m ? [rutaArchivo(m)] : [])), real: e.tipo === "persona" };
  }));
  if (op.sinReales) {
    const real = hallados.find((e) => e.real);
    if (real) throw new Error(`«${real.nombre}» es una persona de una foto: aquí sólo pueden salir personas inventadas.`);
  }
  const van = repartirFotos(hallados.map((e) => e.rutas.length), op.tope);
  if (van.some((n) => !n)) throw new Error("Son demasiados elementos juntos: quita alguno.");
  return {
    rutas: hallados.flatMap((e, i) => e.rutas.slice(0, van[i])),
    grupos: hallados.map(({ tipo, nombre, detalle }, i) => ({ tipo, nombre, detalle, fotos: van[i]! })),
  };
}

/** Lo mismo, como imágenes del motor: lo que recibe un plan de «Crear una imagen». Un retrato se copia una vez. */
export async function referenciasDeElementos(ids: string[]): Promise<{ referencias: string[]; grupos: GrupoElemento[] }> {
  const { rutas, grupos } = await fotosDeElementos(ids);
  const referencias: string[] = [];
  for (const ruta of rutas) {
    const token = path.basename(path.dirname(ruta));
    referencias.push(ES_TOKEN.test(token) ? token : (await guardarMedio({ ruta }, { origen: "subido", interno: true })).token);
  }
  return { referencias, grupos };
}

/** Copia las fotos a la carpeta de un video (`elemento-1.png`…): después se puede borrar el elemento. */
export async function copiarElementos(ids: string[], dir: string, op?: { sinReales?: boolean; tope?: number }): Promise<GrupoElemento[]> {
  const { rutas, grupos } = await fotosDeElementos(ids, op);
  await fs.mkdir(dir, { recursive: true });
  for (const [i, ruta] of rutas.entries()) await correr(FFMPEG, ["-v", "error", "-y", "-i", ruta, "-frames:v", "1", rutaElemento(dir, i)]);
  return grupos;
}
export const rutaElemento = (dir: string, i: number) => path.join(dir, `elemento-${i + 1}.png`);
export const rutasCopiadas = (dir: string, grupos: GrupoElemento[]) => Array.from({ length: grupos.reduce((s, g) => s + g.fotos, 0) }, (_, i) => rutaElemento(dir, i));
export const GrupoZ = z.object({ tipo: z.enum(TIPOS_ELEMENTO), nombre: z.string(), detalle: z.string(), fotos: z.number().int().min(1).max(MAX_FOTOS_ELEMENTO) });
