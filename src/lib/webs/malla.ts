/**
 * El fondo de manchas suaves de color («gradient mesh») de un estilo con `malla`. Los tonos salen del color del
 * negocio y se oscurecen hasta que el texto se lee encima, también dentro de una tarjeta de vidrio. Puro.
 */
import { aHex, ajustarHasta, contraste, leerColor } from "../colores-marca";
import { mezclar } from "./aspecto";
import type { Tema } from "./catalogo";

/** El blanco que suma una tarjeta de vidrio en su punto más claro. */
const VIDRIO = 0.1;

/** El mismo color con el tono girado. */
function girar(hex: string, grados: number): string {
  const { r, g, b } = leerColor(hex)!;
  const c = Math.cos((grados * Math.PI) / 180), s = Math.sin((grados * Math.PI) / 180) / Math.sqrt(3), k = (1 - c) / 3;
  const v = (x: number, y: number, z: number) => Math.min(255, Math.max(0, Math.round(x * (c + k) + y * (k - s) + z * (k + s))));
  return aHex({ r: v(r, g, b), g: v(g, b, r), b: v(b, r, g) });
}

/** El estilo con su fondo teñido por el color del negocio; igual que antes si no lleva malla o no hay color. */
export function tenir(t: Tema, color: string | undefined): Tema {
  const c = t.malla && color ? leerColor(color) : null;
  if (!c) return t;
  const fondo = mezclar("#0b090d", aHex(c), 0.16);
  return { ...t, fondo, superficie: mezclar(fondo, "#ffffff", 0.07), borde: mezclar(fondo, t.tinta, 0.22), tenue: mezclar(t.tinta, fondo, 0.16), banda: mezclar(fondo, "#000000", 0.45) };
}

/** Los tonos de las manchas y el color de los enlaces, legible sobre todos ellos. */
export function tonosMalla(t: Tema, acento: string): { tonos: string[]; enlace: string } {
  const seLee = (tono: string) => contraste(leerColor(t.tenue)!, leerColor(mezclar(tono, "#ffffff", VIDRIO))!) >= 4.5;
  const tonos = [0, -28, -52].map((giro) => {
    let parte = 0.6;
    while (parte > 0 && !seLee(mezclar(t.fondo, girar(acento, giro), parte))) parte -= 0.05;
    return mezclar(t.fondo, girar(acento, giro), Math.max(0, parte));
  });
  const enlace = tonos.reduce((e, tono) => ajustarHasta(e, mezclar(tono, "#ffffff", VIDRIO), 4.5) ?? e, acento);
  return { tonos, enlace };
}

/** Fijo detrás de todo: no se vuelve a pintar al bajar. */
export const cssMalla = ([a, b, c]: string[]) =>
  `body::before{content:"";position:fixed;inset:0;height:100lvh;z-index:-1;background:radial-gradient(70% 60% at 12% 8%,${a},transparent),radial-gradient(65% 65% at 92% 30%,${b},transparent),radial-gradient(80% 60% at 30% 100%,${c},transparent)}\n`;
