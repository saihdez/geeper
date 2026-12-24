/**
 * Lo que ya se hizo en Geeper y se puede volver a usar como entrada de otra herramienta (por ejemplo, una
 * receta de Workflows que pide una imagen, un video o un audio): la Biblioteca de medios (imágenes, audios y
 * videos de las herramientas y de ArtCraft), los resultados de otras recetas, los avatares, los videos
 * terminados, las escenas 3D y tus voces. Si una fuente falla, las demás se muestran igual.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { listarMedios } from "./artcraft-motor/medios";
import { listarAvatares, vistaAvatar } from "@/lib/avatares";
import { db } from "@/lib/db";
import { archivosCorrida3d, listarCorridas3d } from "./escenas3d";
import { dirDatos, dirProyecto } from "@/lib/rutas";
import { listarGuardadas } from "@/lib/voces";
import { listarCorridas } from "@/lib/workflows";

export type TipoEntrada = "image" | "video" | "audio";
export const ORIGENES = ["biblioteca", "recetas", "avatares", "videos", "escenas3d", "voces"] as const;
export type OrigenMedio = (typeof ORIGENES)[number];

export interface MedioGeeper {
  clave: string;
  tipo: TipoEntrada;
  origen: OrigenMedio;
  titulo: string;
  /** ISO. */
  fecha: string;
  /** De dónde se lee el archivo (mismo origen). */
  url: string;
  /** Una imagen chica para la lista, o null. */
  miniatura: string | null;
  /** Nombre de archivo con su extensión: la receta decide por la extensión si le sirve. */
  nombre: string;
}

const MAX = 300;
const archivo = (rel: string) => `/api/archivos/${rel.split(/[\\/]/).map(encodeURIComponent).join("/")}`;
const corto = (t: string, max = 70) => (t.length > max ? `${t.slice(0, max - 1)}…` : t);
/** «Una foto de playa» → «una-foto-de-playa.png» (función pura). */
export function nombreArchivo(titulo: string, ext: string): string {
  const base = titulo.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return `${base || "archivo"}.${ext.replace(/^\./, "")}`;
}

async function biblioteca(): Promise<MedioGeeper[]> {
  return (await listarMedios())
    .filter((m) => !m.interno && !m.quitado && (m.clase === "image" || m.clase === "video" || m.clase === "audio"))
    .map((m) => {
      const tipo = m.clase as TipoEntrada;
      const titulo = corto(m.nombre ?? m.prompt ?? (tipo === "image" ? "Imagen" : tipo === "video" ? "Video" : "Audio"));
      return {
        clave: `medio:${m.token}`, tipo, origen: "biblioteca" as const, titulo, fecha: m.creado,
        url: tipo === "audio" ? `/api/audio/${m.token}` : `/api/biblioteca/${m.token}`,
        miniatura: tipo === "audio" ? null : `/api/biblioteca/${m.token}?miniatura`,
        nombre: nombreArchivo(titulo, m.tipo),
      };
    });
}

async function recetas(): Promise<MedioGeeper[]> {
  const tipos: Record<string, TipoEntrada | undefined> = { imagen: "image", video: "video", audio: "audio" };
  return (await listarCorridas())
    .filter((c) => c.estado === "hecha")
    .flatMap((c) => c.salidas.flatMap((s, i): MedioGeeper[] => {
      const tipo = tipos[s.tipo];
      if (!tipo) return [];
      const url = archivo(`workflows/${c.id}/${s.archivo}`);
      const titulo = corto(c.salidas.length > 1 ? `${c.titulo} (${i + 1})` : c.titulo);
      return [{ clave: `receta:${c.id}:${s.archivo}`, tipo, origen: "recetas", titulo, fecha: c.creada, url, miniatura: tipo === "image" ? url : null, nombre: nombreArchivo(titulo, path.extname(s.archivo)) }];
    }));
}

async function avatares(): Promise<MedioGeeper[]> {
  return (await listarAvatares()).map((a) => {
    const v = vistaAvatar(a);
    return { clave: `avatar:${a.id}`, tipo: "image" as const, origen: "avatares" as const, titulo: a.nombre, fecha: a.actualizado, url: v.retrato, miniatura: v.retrato, nombre: nombreArchivo(a.nombre, path.extname(v.retrato.split("?")[0]!) || "png") };
  });
}

async function videos(): Promise<MedioGeeper[]> {
  const proyectos = await db.proyecto.findMany({
    where: { estado: { not: "papelera" } },
    orderBy: { creado: "desc" },
    take: 100,
    select: { slug: true, nombre: true, tema: true, renders: { where: { estado: { not: "rechazado" } }, orderBy: { creado: "desc" }, take: 1, select: { ruta: true, creado: true } } },
  });
  return proyectos.flatMap((p): MedioGeeper[] => {
    const r = p.renders[0];
    if (!r || !existsSync(path.join(dirProyecto(p.slug), r.ruta))) return [];
    const titulo = corto(p.nombre || p.tema || "Video");
    return [{
      clave: `video:${p.slug}`, tipo: "video", origen: "videos", titulo, fecha: r.creado.toISOString(), url: archivo(`${p.slug}/${r.ruta}`),
      miniatura: `/api/miniatura?p=${encodeURIComponent(p.slug)}&ruta=${encodeURIComponent(r.ruta)}&t=1`, nombre: nombreArchivo(titulo, path.extname(r.ruta)),
    }];
  });
}

async function escenas3d(): Promise<MedioGeeper[]> {
  return (await listarCorridas3d())
    .filter((c) => c.estado === "hecha")
    .flatMap((c): MedioGeeper[] => {
      const f = archivosCorrida3d(c);
      const base = { origen: "escenas3d" as const, titulo: corto(c.titulo), fecha: c.creada, miniatura: f.portada ? archivo(f.portada) : null };
      return [
        ...(f.video && existsSync(path.join(dirDatos(), f.video)) ? [{ ...base, clave: `3d:${c.id}:video`, tipo: "video" as const, url: archivo(f.video), nombre: nombreArchivo(c.titulo, "mp4") }] : []),
        ...(f.imagen && existsSync(path.join(dirDatos(), f.imagen)) ? [{ ...base, clave: `3d:${c.id}:imagen`, tipo: "image" as const, url: archivo(f.imagen), miniatura: archivo(f.imagen), nombre: nombreArchivo(c.titulo, "png") }] : []),
      ];
    });
}

async function voces(): Promise<MedioGeeper[]> {
  return (await listarGuardadas()).map((v) => ({
    clave: `voz:${v.id}`, tipo: "audio" as const, origen: "voces" as const, titulo: v.nombre, fecha: v.creada,
    url: archivo(`voces/${v.id}/referencia.wav`), miniatura: null, nombre: nombreArchivo(v.nombre, "wav"),
  }));
}

const FUENTES: Record<OrigenMedio, () => Promise<MedioGeeper[]>> = { biblioteca, recetas, avatares, videos, escenas3d, voces };

/** Lo de un tipo, de lo más nuevo a lo más viejo, y qué fuentes no se pudieron leer. */
export async function listarMediosGeeper(tipo: TipoEntrada, fuentes: Partial<typeof FUENTES> = FUENTES): Promise<{ medios: MedioGeeper[]; fallaron: OrigenMedio[] }> {
  const fallaron: OrigenMedio[] = [];
  const listas = await Promise.all(Object.entries(fuentes).map(async ([origen, leer]) => {
    try {
      return await leer!();
    } catch {
      fallaron.push(origen as OrigenMedio);
      return [];
    }
  }));
  const medios = listas.flat().filter((m) => m.tipo === tipo).sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, MAX);
  return { medios, fallaron };
}
