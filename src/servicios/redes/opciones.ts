/**
 * Cómo publica cada cuenta (docs/PUBLICAR.md §15): la privacidad y lo que cada red deja configurar. Sirve en el
 * navegador y en el servidor: sin base ni secretos. Cada adaptador traduce estas opciones a los campos de su API.
 */
import { z } from "zod";
import type { IdRed, Privacidad } from "./tipos";

const si = z.boolean().catch(true);
const no = z.boolean().catch(false);

export const OpcionesPublicar = z.object({
  /** null = la primera que admite la red. */
  privacidad: z.enum(["publico", "no_listado", "privado", "borrador"]).nullable().catch(null),
  /** Texto que se suma al final de la descripción (enlace, hashtags). */
  pie: z.string().max(500).catch(""),
  // YouTube y TikTok
  /** Avisar que el video tiene contenido hecho con IA. */
  ia: no,
  // YouTube
  ninos: no,
  avisar: si,
  incrustar: si,
  estadisticas: si,
  creativeCommons: no,
  categoria: z.string().regex(/^\d{1,2}$/).catch("22"),
  /** Separadas por coma. */
  etiquetas: z.string().max(400).catch(""),
  // TikTok
  comentarios: si,
  duetos: si,
  pegar: si,
  marcaPropia: no,
  marcaPagada: no,
  // Instagram
  enFeed: si,
  /** Hasta 3 usuarios, separados por coma. */
  colaboradores: z.string().max(120).catch(""),
  portadaSegundo: z.number().min(0).max(600).catch(0),
});
export type OpcionesPublicar = z.infer<typeof OpcionesPublicar>;
export type Interruptores = { [K in keyof OpcionesPublicar]: OpcionesPublicar[K] extends boolean ? K : never }[keyof OpcionesPublicar];

/** Completa lo que falte (o lo que no se entienda) con lo de siempre. */
export const leerOpciones = (x: unknown): OpcionesPublicar => OpcionesPublicar.parse(x && typeof x === "object" ? x : {});

/** Todo lo que la red ofrece, aunque hoy no se pueda (TikTok, hasta que apruebe la app). */
export const PRIVACIDADES_RED: Record<IdRed, Privacidad[]> = {
  youtube: ["privado", "no_listado", "publico"],
  tiktok: ["borrador", "privado", "publico"],
  instagram: ["borrador", "publico"],
  facebook: ["borrador", "publico"],
};

export const INTERRUPTORES: Record<IdRed, Interruptores[]> = {
  youtube: ["ia", "ninos", "avisar", "incrustar", "estadisticas", "creativeCommons"],
  tiktok: ["comentarios", "duetos", "pegar", "ia", "marcaPropia", "marcaPagada"],
  instagram: ["enFeed"],
  facebook: [],
};

export const CATEGORIAS_YOUTUBE = ["1", "2", "10", "15", "17", "19", "20", "22", "23", "24", "25", "26", "27", "28", "29"] as const;

/** La privacidad con la que publica la cuenta: la guardada si la red la admite hoy; si no, la primera. */
export function privacidadEfectiva(o: { privacidad: Privacidad | null }, admitidas: Privacidad[]): Privacidad {
  return o.privacidad && admitidas.includes(o.privacidad) ? o.privacidad : (admitidas[0] ?? "privado");
}

/** Suma el texto fijo al final, sin repetirlo y sin pasarse del tope (se recorta la descripción, no el texto fijo). */
export function conPie(descripcion: string, pie: string, max = 5000): string {
  const p = pie.trim();
  if (!p || descripcion.includes(p)) return descripcion;
  const d = descripcion.trimEnd().slice(0, max - p.length - 2);
  return d ? `${d}\n\n${p}` : p;
}

/** Un borrador que está sólo en Geeper: nunca tuvo un trabajo de subida ni existe en la red. */
export const esBorradorDeGeeper = (p: { estado: string; trabajoId?: string | null; idExterno?: string | null }) => p.estado === "borrador" && !p.trabajoId && !p.idExterno;

export const separar = (t: string) => [...new Set(t.split(",").map((x) => x.trim()).filter(Boolean))];
export const usuariosDe = (t: string) => separar(t).map((x) => x.replace(/^@+/, "")).filter(Boolean);
