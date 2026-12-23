/**
 * Los proyectos de ShadyAI: carpetas de conversaciones con instrucciones, archivos de texto de referencia y una
 * memoria. Un archivo JSON por proyecto, junto a las conversaciones (`~/.config/geeper/shady/proyectos`).
 */
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { dirConfig } from "../redes/config";
import { cambiarCharla, listarCharlas, type ResumenCharla } from "./historial";

export const TOPE_NOMBRE = 80;
export const TOPE_INSTRUCCIONES = 8_000;
export const TOPE_ARCHIVO = 100_000;
export const TOPE_ARCHIVOS = 12;
export const TOPE_NOTA = 500;
export const TOPE_NOTAS = 60;
export const TOPE_CONTEXTO = 60_000;

export interface ArchivoProyecto { id: string; nombre: string; texto: string; subido: string }
export interface NotaProyecto { id: string; texto: string; creada: string }
export interface Proyecto {
  id: string;
  nombre: string;
  creado: string;
  actualizado: string;
  instrucciones: string;
  archivos: ArchivoProyecto[];
  memoria: NotaProyecto[];
}
export interface ResumenProyecto {
  id: string; nombre: string; actualizado: string; archivos: number; notas: number; tieneInstrucciones: boolean;
  charlas: Pick<ResumenCharla, "id" | "titulo" | "actualizada" | "fijada">[];
}

const dirProyectos = () => path.join(dirConfig(), "shady", "proyectos");
const ID = /^[a-z0-9-]{8,40}$/;
const ruta = (id: string) => {
  if (!ID.test(id)) throw new Error("Ese proyecto no existe.");
  return path.join(dirProyectos(), `${id}.json`);
};

function escribir(p: Proyecto) {
  const r = ruta(p.id);
  fs.mkdirSync(path.dirname(r), { recursive: true });
  const tmp = `${r}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(p), { mode: 0o600 });
  fs.renameSync(tmp, r);
}

const limpiarNombre = (n: string) => {
  const v = n.replace(/\s+/g, " ").trim().slice(0, TOPE_NOMBRE);
  if (!v) throw new Error("Escribe un nombre.");
  return v;
};

export function leerProyecto(id: string): Proyecto | null {
  try {
    const p = JSON.parse(fs.readFileSync(ruta(id), "utf8")) as Proyecto;
    return { ...p, archivos: p.archivos ?? [], memoria: p.memoria ?? [], instrucciones: p.instrucciones ?? "" };
  } catch { return null; }
}
function existente(id: string): Proyecto {
  const p = leerProyecto(id);
  if (!p) throw new Error("Ese proyecto ya no existe.");
  return p;
}

export function listarProyectos(): ResumenProyecto[] {
  let archivos: string[] = [];
  try { archivos = fs.readdirSync(dirProyectos()).filter((f) => f.endsWith(".json")); } catch { return []; }
  const charlas = listarCharlas();
  const lista: ResumenProyecto[] = [];
  for (const f of archivos) {
    const p = leerProyecto(f.slice(0, -5));
    if (!p) continue;
    lista.push({
      id: p.id, nombre: p.nombre, actualizado: p.actualizado, archivos: p.archivos.length, notas: p.memoria.length,
      tieneInstrucciones: !!p.instrucciones.trim(),
      charlas: charlas.filter((c) => c.proyecto === p.id).map((c) => ({ id: c.id, titulo: c.titulo, actualizada: c.actualizada, fijada: c.fijada })),
    });
  }
  return lista.sort((a, b) => b.actualizado.localeCompare(a.actualizado));
}

export function crearProyecto(nombre: string): Proyecto {
  const ahora = new Date().toISOString();
  const p: Proyecto = { id: randomUUID(), nombre: limpiarNombre(nombre), creado: ahora, actualizado: ahora, instrucciones: "", archivos: [], memoria: [] };
  escribir(p);
  return p;
}

export function cambiarProyecto(id: string, c: { nombre?: string; instrucciones?: string }): Proyecto {
  const p = existente(id);
  if (c.nombre !== undefined) p.nombre = limpiarNombre(c.nombre);
  if (c.instrucciones !== undefined) {
    if (c.instrucciones.length > TOPE_INSTRUCCIONES) throw new Error(`Las instrucciones son muy largas (hasta ${TOPE_INSTRUCCIONES} letras).`);
    p.instrucciones = c.instrucciones;
  }
  p.actualizado = new Date().toISOString();
  escribir(p);
  return p;
}

/** Borra el proyecto; sus conversaciones se quedan, sueltas. */
export function borrarProyecto(id: string): void {
  const r = ruta(id);
  for (const c of listarCharlas()) if (c.proyecto === id) cambiarCharla(c.id, { proyecto: null });
  fs.rmSync(r, { force: true });
}

/** ¿Parece texto? Sin caracteres nulos ni de control raros (pura). */
export function esTexto(s: string): boolean {
  return !/[\u0000-\u0008\u000e-\u001f�]/.test(s.slice(0, 20_000));
}

export function subirArchivo(id: string, nombre: string, texto: string): Proyecto {
  const p = existente(id);
  const n = nombre.replace(/[\\/]/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
  if (!n) throw new Error("El archivo no tiene nombre.");
  if (!esTexto(texto)) throw new Error("Sólo puedes subir archivos de texto o de código.");
  if (!texto.trim()) throw new Error("Ese archivo está vacío.");
  if (texto.length > TOPE_ARCHIVO) throw new Error(`Ese archivo es muy grande (hasta ${TOPE_ARCHIVO.toLocaleString("es")} letras).`);
  const otros = p.archivos.filter((a) => a.nombre !== n);
  if (otros.length >= TOPE_ARCHIVOS) throw new Error(`Un proyecto admite hasta ${TOPE_ARCHIVOS} archivos.`);
  p.archivos = [...otros, { id: randomUUID(), nombre: n, texto, subido: new Date().toISOString() }];
  p.actualizado = new Date().toISOString();
  escribir(p);
  return p;
}

export function quitarArchivo(id: string, archivo: string): Proyecto {
  const p = existente(id);
  p.archivos = p.archivos.filter((a) => a.id !== archivo);
  p.actualizado = new Date().toISOString();
  escribir(p);
  return p;
}

function textoNota(t: string) {
  const v = t.replace(/\s+/g, " ").trim();
  if (!v) throw new Error("Escribe la nota.");
  if (v.length > TOPE_NOTA) throw new Error(`La nota es muy larga (hasta ${TOPE_NOTA} letras).`);
  return v;
}
export function agregarNota(id: string, texto: string): Proyecto {
  const p = existente(id);
  if (p.memoria.length >= TOPE_NOTAS) throw new Error(`La memoria admite hasta ${TOPE_NOTAS} notas.`);
  p.memoria = [...p.memoria, { id: randomUUID(), texto: textoNota(texto), creada: new Date().toISOString() }];
  p.actualizado = new Date().toISOString();
  escribir(p);
  return p;
}
export function editarNota(id: string, nota: string, texto: string): Proyecto {
  const p = existente(id);
  if (!p.memoria.some((n) => n.id === nota)) throw new Error("Esa nota ya no existe.");
  const nuevo = textoNota(texto);
  p.memoria = p.memoria.map((n) => (n.id === nota ? { ...n, texto: nuevo } : n));
  p.actualizado = new Date().toISOString();
  escribir(p);
  return p;
}
export function quitarNota(id: string, nota: string): Proyecto {
  const p = existente(id);
  p.memoria = p.memoria.filter((n) => n.id !== nota);
  p.actualizado = new Date().toISOString();
  escribir(p);
  return p;
}

/**
 * El texto que se antepone a cada conversación del proyecto: instrucciones, memoria y archivos, con un tope de
 * largo (pura). Lo que no cabe se deja fuera, archivo por archivo, y `recortado` avisa.
 */
export function armarContexto(p: Proyecto, tope = TOPE_CONTEXTO): { texto: string; recortado: boolean } {
  const partes: string[] = [`[Proyecto «${p.nombre}»: usa esto en toda la conversación.]`];
  if (p.instrucciones.trim()) partes.push(`Instrucciones del proyecto:\n${p.instrucciones.trim()}`);
  if (p.memoria.length) partes.push(`Memoria del proyecto (cosas que debes recordar):\n${p.memoria.map((n) => `- ${n.texto}`).join("\n")}`);
  let texto = partes.join("\n\n");
  let recortado = false;
  if (texto.length > tope) { texto = texto.slice(0, tope).trimEnd(); recortado = true; }
  for (const a of p.archivos) {
    const bloque = `\n\nArchivo de referencia «${a.nombre}»:\n${a.texto}`;
    const queda = tope - texto.length;
    if (bloque.length <= queda) { texto += bloque; continue; }
    recortado = true;
    if (queda > 400) texto += `${bloque.slice(0, queda).trimEnd()}\n[…recortado]`;
    break;
  }
  return { texto, recortado };
}

export function contextoDeProyecto(id: string): { texto: string; recortado: boolean } {
  return armarContexto(existente(id));
}
