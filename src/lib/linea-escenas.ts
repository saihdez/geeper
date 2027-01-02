/**
 * Posición de cada escena en la línea de tiempo (sale del orden de las pistas, no se guarda). Va aparte de
 * linea.ts para que quien sólo necesita las escenas (caras, burbuja) no dependa de los subtítulos.
 */
import { fusionarRecortes, pista, type Clip, type Escena, type Proyecto } from "./esquema";

/** Tramo de voz que suena (lo que queda tras los recortes), en tiempo del asset de voz. */
export interface Tramo {
  inicio: number;
  fin: number;
  /** Dónde empieza dentro de la escena, ya sin los recortes anteriores (s). */
  enEscena: number;
}

export interface EscenaEnLinea {
  indice: number;
  escena: Escena;
  voz: Clip;
  visual: Clip;
  /** Inicio y duración en la línea de tiempo final (la duración ya descuenta los recortes). */
  inicio: number;
  duracion: number;
  tramos: Tramo[];
}

/** Silencio al inicio (s): la imagen ya se ve y el primer subtítulo tiene de dónde anticiparse. */
export const ENTRADA = 0.3;

/** Lo que suena del clip de voz de una escena: su rango menos los recortes de la edición por texto. */
export function tramosDeVoz(escena: Escena, voz: Clip): Tramo[] {
  const desde = voz.rango.inicio;
  const hasta = desde + voz.rango.duracion;
  const quitados = fusionarRecortes(escena.recortes, desde, hasta);
  const out: Tramo[] = [];
  let t = desde;
  let enEscena = 0;
  for (const r of [...quitados, { inicio: hasta, fin: hasta }]) {
    if (r.inicio - t > 0.02) {
      out.push({ inicio: t, fin: r.inicio, enEscena });
      enEscena += r.inicio - t;
    }
    t = Math.max(t, r.fin);
  }
  return out;
}

export function escenasEnLinea(p: Proyecto): EscenaEnLinea[] {
  const voz = pista(p, "voz").clips;
  const visual = pista(p, "visual").clips;
  let t = ENTRADA;
  return voz.map((c, i) => {
    const escena = p.escenas[c.escena ?? ""];
    const v = visual[i];
    if (!escena || !v) throw new Error(`Escena inconsistente en la posición ${i}`);
    const tramos = tramosDeVoz(escena, c);
    const duracion = tramos.reduce((s, x) => s + (x.fin - x.inicio), 0);
    const r = { indice: i, escena, voz: c, visual: v, inicio: t, duracion, tramos };
    t += duracion;
    return r;
  });
}

export function duracionEscenas(p: Proyecto): number {
  return ENTRADA + escenasEnLinea(p).reduce((s, e) => s + e.duracion, 0);
}

/** El tramo que contiene `t` (o -1 si cae en un recorte o fuera del clip). */
export function tramoDe(tramos: Tramo[], t: number): number {
  return tramos.findIndex((x) => t >= x.inicio - 1e-6 && t <= x.fin + 1e-6);
}
