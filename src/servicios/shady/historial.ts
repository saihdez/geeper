/**
 * El historial de ShadyAI: las charlas guardadas (una por archivo) y las marcas de las tareas (fijada y
 * nombre). Vive en la configuración de Geeper de esta computadora (`~/.config/geeper/shady`), no en el repo.
 */
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { dirConfig } from "../redes/config";

export const MensajeGuardado = z.object({
  rol: z.enum(["persona", "ia"]),
  texto: z.string().max(200_000),
  motor: z.string().max(120).optional(),
  visible: z.string().max(200_000).optional(),
  adjunto: z.string().max(300).optional(),
  segundos: z.number().optional(),
  /** Con «Automático»: por qué eligió ese modelo. */
  razon: z.string().max(200).optional(),
  /** Para votar la respuesta (👍/👎) y el voto que se le dio. */
  rid: z.string().uuid().optional(),
  voto: z.union([z.literal(1), z.literal(-1)]).optional(),
  /** Una imagen pedida desde la conversación: el id de su trabajo (src/servicios/shady/imagenes.ts). */
  imagen: z.string().regex(/^[\w-]{1,80}$/).optional(),
  /** Marca un resumen de lo anterior («/compact»): desde aquí es lo que el modelo ve. */
  resumen: z.boolean().optional(),
});
export type MensajeGuardado = z.infer<typeof MensajeGuardado>;

export interface Charla {
  id: string;
  titulo: string;
  creada: string;
  actualizada: string;
  fijada: boolean;
  motor: string;
  /** El proyecto al que pertenece (si hay). */
  proyecto?: string;
  mensajes: MensajeGuardado[];
}
export type ResumenCharla = Omit<Charla, "mensajes"> & { mensajes: number };
export interface Marca { fijada?: boolean; titulo?: string }

const dir = () => path.join(dirConfig(), "shady");
const dirCharlas = () => path.join(dir(), "charlas");
const rutaMarcas = () => path.join(dir(), "marcas.json");
const ID = /^[a-z0-9-]{8,40}$/;
const rutaCharla = (id: string) => {
  if (!ID.test(id)) throw new Error("Esa conversación no existe.");
  return path.join(dirCharlas(), `${id}.json`);
};

/** Título a partir del primer mensaje: una línea, sin saltos, de 60 caracteres como mucho (pura). */
export function tituloDe(texto: string): string {
  const linea = texto.replace(/\s+/g, " ").trim();
  if (!linea) return "Conversación nueva";
  return linea.length > 60 ? `${linea.slice(0, 57).trimEnd()}…` : linea;
}

function escribir(ruta: string, datos: unknown) {
  fs.mkdirSync(path.dirname(ruta), { recursive: true });
  const tmp = `${ruta}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(datos), { mode: 0o600 });
  fs.renameSync(tmp, ruta);
}

export function leerCharla(id: string): Charla | null {
  try { return JSON.parse(fs.readFileSync(rutaCharla(id), "utf8")) as Charla; } catch { return null; }
}

export function listarCharlas(): ResumenCharla[] {
  let archivos: string[] = [];
  try { archivos = fs.readdirSync(dirCharlas()).filter((f) => f.endsWith(".json")); } catch { return []; }
  const lista: ResumenCharla[] = [];
  for (const f of archivos) {
    const c = leerCharla(f.slice(0, -5));
    if (c) lista.push({ ...c, mensajes: c.mensajes.length });
  }
  return lista.sort((a, b) => b.actualizada.localeCompare(a.actualizada));
}

/** Guarda los mensajes de una charla; sin id crea una nueva. Devuelve la charla guardada. */
export function guardarCharla(d: { id?: string; motor: string; mensajes: MensajeGuardado[]; proyecto?: string }): Charla {
  const ahora = new Date().toISOString();
  const previa = d.id ? leerCharla(d.id) : null;
  if (d.id && !previa) throw new Error("Esa conversación ya no existe.");
  const primera = d.mensajes.find((m) => m.rol === "persona");
  const charla: Charla = previa
    ? { ...previa, motor: d.motor, mensajes: d.mensajes, actualizada: ahora }
    : { id: randomUUID(), titulo: tituloDe(primera?.visible ?? primera?.texto ?? ""), creada: ahora, actualizada: ahora, fijada: false, motor: d.motor, mensajes: d.mensajes, ...(d.proyecto && ID.test(d.proyecto) ? { proyecto: d.proyecto } : {}) };
  escribir(rutaCharla(charla.id), charla);
  return charla;
}

export function cambiarCharla(id: string, cambios: Marca & { proyecto?: string | null }): Charla {
  const c = leerCharla(id);
  if (!c) throw new Error("Esa conversación ya no existe.");
  const { proyecto: _p, ...resto } = c;
  void _p;
  const proy = cambios.proyecto === undefined ? c.proyecto : cambios.proyecto;
  const nueva = { ...resto, ...(proy && ID.test(proy) ? { proyecto: proy } : {}), ...(cambios.fijada !== undefined ? { fijada: cambios.fijada } : {}), ...(cambios.titulo ? { titulo: tituloDe(cambios.titulo) } : {}) };
  escribir(rutaCharla(id), nueva);
  return nueva;
}

export function borrarCharla(id: string): void {
  fs.rmSync(rutaCharla(id), { force: true });
}

export function leerMarcas(): Record<string, Marca> {
  try { return JSON.parse(fs.readFileSync(rutaMarcas(), "utf8")) as Record<string, Marca>; } catch { return {}; }
}

/** Fija o renombra una tarea (las tareas viven en el servicio de ShadyAI; esto es sólo cómo se ven). */
export function marcarTarea(id: string, cambios: Marca): Marca {
  if (!/^[a-z0-9]{6,40}$/.test(id)) throw new Error("Esa tarea no existe.");
  const marcas = leerMarcas();
  const m = { ...marcas[id], ...(cambios.fijada !== undefined ? { fijada: cambios.fijada } : {}), ...(cambios.titulo ? { titulo: tituloDe(cambios.titulo) } : {}) };
  marcas[id] = m;
  escribir(rutaMarcas(), marcas);
  return m;
}

export function olvidarTarea(id: string): void {
  const marcas = leerMarcas();
  if (!(id in marcas)) return;
  delete marcas[id];
  escribir(rutaMarcas(), marcas);
}
