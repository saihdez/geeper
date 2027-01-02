/**
 * Dibujos de línea en 3D que responden al cursor o al dedo (Hairline, MIT) para la portada de una web sin foto.
 * El código de cada uno está en `public/dibujos/<id>.js`, hecho con `pnpm dibujos:web`. Puro: sirve en el navegador.
 */
import type { IdPreset } from "../perfil";
import type { IdObjetivo, Seccion } from "./esquema";

export const DIBUJOS = ["terrain", "settle", "hub", "basket", "rail", "slow", "laptop", "phone", "keyboard", "turntable", "phosphor", "padlock"] as const;
export type IdDibujo = (typeof DIBUJOS)[number];

/** Un restaurante o un salón necesitan su foto, no un dibujo: salen sin él y la persona puede ponerlo. */
const POR_NEGOCIO: Partial<Record<IdPreset, IdDibujo>> = { tienda: "basket", servicios: "settle", tecnologia: "laptop", creador: "phone", eventos: "phosphor", generico: "terrain" };

export const dibujoDePartida = (preset: IdPreset, objetivo: IdObjetivo): IdDibujo | undefined => (objetivo === "evento" ? "phosphor" : POR_NEGOCIO[preset]);

/** La portada de una web nueva con su dibujo, si no tiene foto. `lateral`: al lado del texto. */
export const conDibujo = (secciones: Seccion[], dibujo: IdDibujo | undefined, lateral: boolean): Seccion[] =>
  secciones.map((s) =>
    s.tipo === "portada" && dibujo && !s.datos.imagenes?.length && !s.datos.telon ? { ...s, ...(lateral && s.variante !== "luz" ? { variante: "lateral" } : {}), datos: { ...s.datos, dibujo } } : s,
  );

/** Los dibujos que usa una página, sin repetir. */
export const dibujosDe = (html: string): IdDibujo[] => DIBUJOS.filter((d) => html.includes(`data-dibujo="${d}"`));
