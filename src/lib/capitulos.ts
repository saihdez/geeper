/**
 * Capítulos de YouTube a partir de las escenas: sólo videos horizontales de más de 2 minutos. YouTube
 * pide el primero en 0:00, al menos 3 y 10 s como mínimo cada uno. El nombre sale de un texto que la
 * escena ya tiene; si a algún capítulo le falta uno corto y claro, no se pone ninguno. Pura.
 */
import type { Proyecto } from "./esquema";
import { duracionEscenas, escenasEnLinea } from "./linea";

export const DURACION_CON_CAPITULOS = 120;
const MINIMO = 10;
const LARGO_NOMBRE = 50;

export interface Capitulo {
  inicio: number;
  nombre: string;
}

/** «Título» o «rótulo» puesto en la escena; si no, su primera frase cuando es corta. */
function nombreDe(p: Proyecto, inicio: number, fin: number, narracion: string): string | null {
  const limpio = (s: string) => s.replace(/[<>]/g, "").replace(/\s+/g, " ").trim().replace(/[.,;:…]+$/, "");
  const rotulo = p.textos.find((t) => t.estilo !== "cita" && t.inicio >= inicio - 0.05 && t.inicio < fin);
  const frase = narracion.split(/(?<=[.!?…])\s/)[0] ?? "";
  for (const candidato of [rotulo?.texto ?? "", frase]) {
    const n = limpio(candidato);
    if (n.length >= 3 && n.length <= LARGO_NOMBRE) return n;
  }
  return null;
}

export function capitulos(p: Proyecto): Capitulo[] {
  if (p.formato !== "16:9") return [];
  const total = duracionEscenas(p);
  if (total <= DURACION_CON_CAPITULOS) return [];
  const out: Capitulo[] = [];
  for (const e of escenasEnLinea(p)) {
    // El primero arranca en 0:00; los demás, cuando el anterior ya duró lo mínimo y queda sitio.
    const inicio = out.length === 0 ? 0 : Math.floor(e.inicio);
    const anterior = out.at(-1);
    if (anterior && (inicio - anterior.inicio < MINIMO || total - inicio < MINIMO)) continue;
    const nombre = nombreDe(p, e.inicio, e.inicio + e.duracion, e.escena.texto);
    if (!nombre) return [];
    out.push({ inicio, nombre });
  }
  return out.length >= 3 ? out : [];
}

/** «0:00», «12:05», «1:02:09». */
export function marcaDeTiempo(segundos: number): string {
  const s = Math.floor(segundos);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const dos = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${dos(m)}:${dos(s % 60)}` : `${m}:${dos(s % 60)}`;
}

export const textoCapitulos = (cs: Capitulo[]) => cs.map((c) => `${marcaDeTiempo(c.inicio)} ${c.nombre}`).join("\n");
