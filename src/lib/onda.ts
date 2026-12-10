/**
 * «Onda de la voz»: una línea tipo osciloscopio con el volumen de la voz, que avanza con el video. Es una
 * sola figura SVG con todo el audio que se desliza (un solo movimiento lineal): pesa poco y la vista
 * previa se ve igual que el render.
 */
import { spawn } from "node:child_process";
import path from "node:path";
import type { Proyecto } from "./esquema";
import { mezclar } from "./mezcla";
import { FFMPEG } from "./rutas";

/** Muestras de volumen por segundo de video. */
export const ONDA_POR_SEGUNDO = 15;
/** Segundos de audio que se ven a lo ancho del cuadro. */
export const ONDA_VENTANA = 6;
const FRECUENCIA = 8000;

export const POSICIONES_ONDA = { arriba: 0.17, centro: 0.5, abajo: 0.84 } as const;
export type PosicionOnda = keyof typeof POSICIONES_ONDA;

/** Volumen (0..1) por tramo a partir de audio mono de 16 bits; lo más fuerte queda en 1 (función pura). */
export function envolventeDe(pcm: Buffer, frecuencia = FRECUENCIA, porSegundo = ONDA_POR_SEGUNDO): number[] {
  const muestras = Math.floor(pcm.length / 2);
  const tramos = Math.ceil((muestras / frecuencia) * porSegundo);
  const out: number[] = [];
  for (let i = 0; i < tramos; i++) {
    const a = Math.floor((i * frecuencia) / porSegundo);
    const b = Math.min(muestras, Math.floor(((i + 1) * frecuencia) / porSegundo));
    let suma = 0;
    for (let j = a; j < b; j++) {
      const v = pcm.readInt16LE(j * 2) / 32768;
      suma += v * v;
    }
    out.push(b > a ? Math.sqrt(suma / (b - a)) : 0);
  }
  const maximo = Math.max(0, ...out);
  // Un silencio casi total no se amplifica hasta llenar la pantalla.
  return out.map((v) => Math.round((v / Math.max(maximo, 0.02)) * 1000) / 1000);
}

/** Volumen de un archivo de audio (con ffmpeg, en el procesador). */
export function envolventeDeArchivo(ruta: string): Promise<number[]> {
  return new Promise((resolve, reject) => {
    const p = spawn(FFMPEG, ["-hide_banner", "-loglevel", "error", "-i", ruta, "-ac", "1", "-ar", String(FRECUENCIA), "-f", "s16le", "-"], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    const trozos: Buffer[] = [];
    let error = "";
    p.stdout.on("data", (d: Buffer) => trozos.push(d));
    p.stderr.on("data", (d: Buffer) => (error += d.toString()));
    p.on("error", reject);
    p.on("close", (codigo) => (codigo === 0 ? resolve(envolventeDe(Buffer.concat(trozos))) : reject(new Error(error.trim() || `ffmpeg salió con ${codigo}`))));
  });
}

/** Volumen de la voz del video (sin música ni efectos); vacío si el video no lleva onda. */
export async function volumenDeVoz(p: Proyecto, dirProyecto: string, total: number): Promise<number[]> {
  if (!p.onda) return [];
  const soloVoz = { ...p, pistas: p.pistas.filter((x) => x.id === "voz" || (x.id !== "musica" && x.tipo !== "audio")) };
  const wav = path.join(dirProyecto, "build", "onda-voz.wav");
  await mezclar(soloVoz, dirProyecto, total, false, wav, () => {});
  return envolventeDeArchivo(wav);
}

/** El trazo: barras simétricas, una por muestra, separadas `paso` píxeles (función pura). */
export function trazoOnda(volumen: number[], paso: number, alto: number): string {
  return volumen
    .map((v, i) => {
      const medio = Math.max(2, (v * alto) / 2);
      return `M${Math.round(i * paso * 10) / 10} ${Math.round((alto / 2 - medio) * 10) / 10}v${Math.round(medio * 20) / 10}`;
    })
    .join("");
}
