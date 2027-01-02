/**
 * Cómo se ve la página de una marca: fondos, letras, botones y portada. Se lee de su web (marca-web.ts), se
 * guarda en su memoria y sirve para que una web nueva se parezca a la que ya tiene. Puro: sirve en el navegador.
 */
import { z } from "zod";
import { aHex, ajustarHasta, contraste, leerColor } from "../colores-marca";
import type { Tema } from "./catalogo";

const Color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const Familia = z.string().trim().min(1).max(60).regex(/^[\p{L}\p{N} ]+$/u);

export const Aspecto = z.object({
  fondo: Color,
  /** Fondo de las secciones que se alternan. */
  superficie: Color,
  tinta: Color,
  tenue: Color,
  boton: Color,
  sobreBoton: Color,
  /** El color de la marca, para lo que se quiere resaltar. */
  realce: Color,
  radio: z.string().regex(/^\d{1,3}(\.\d{1,2})?px$/),
  titulos: Familia,
  texto: Familia,
  peso: z.number().int().min(100).max(900).default(700),
  centrada: z.boolean().default(false),
  /** Lo que dice arriba, para partir de ahí. */
  titulo: z.string().max(90).default(""),
  bajada: z.string().max(400).default(""),
  llamado: z.string().max(30).default(""),
});
export type Aspecto = z.infer<typeof Aspecto>;

/** Lo que devuelve la página abierta, con los colores como los da el navegador. */
export interface AspectoCrudo {
  fondo: string;
  secciones: { color: string; area: number }[];
  tinta: string;
  tenue: string;
  boton: { fondo: string; tinta: string; radio: string; texto: string } | null;
  peso: string;
  centrada: boolean;
  titulo: string;
  bajada: string;
}

const hex = (c: string | undefined): string | null => {
  const v = c ? leerColor(c) : null;
  return v && v.a >= 0.5 ? aHex(v) : null;
};
const BLANCO = { r: 255, g: 255, b: 255 };
const NEGRO = { r: 10, g: 10, b: 12 };
export const legibleSobre = (color: string) => {
  const c = leerColor(color)!;
  return aHex(contraste(BLANCO, c) >= contraste(NEGRO, c) ? BLANCO : NEGRO);
};
export function mezclar(a: string, b: string, parte: number): string {
  const x = leerColor(a)!, y = leerColor(b)!;
  const m = (i: number, j: number) => Math.round(i + (j - i) * parte);
  return aHex({ r: m(x.r, y.r), g: m(x.g, y.g), b: m(x.b, y.b) });
}
export const esOscuro = (color: string) => legibleSobre(color) === aHex(BLANCO);

/** null si la página no deja ver lo básico (sin fondo o sin letra). */
export function resumirAspecto(c: AspectoCrudo, letras: { titulos: string; texto: string }, realce?: string): Aspecto | null {
  const fondo = hex(c.fondo) ?? "#ffffff";
  const tinta = hex(c.tinta);
  if (!tinta || contraste(leerColor(fondo)!, leerColor(tinta)!) < 3) return null;
  const areas = new Map<string, number>();
  for (const s of c.secciones) {
    const h = hex(s.color);
    // Otro fondo de la misma familia: ni el de la página ni una franja con los colores al revés.
    if (h && h !== fondo && esOscuro(h) === esOscuro(fondo)) areas.set(h, (areas.get(h) ?? 0) + s.area);
  }
  const superficie = [...areas].sort((a, b) => b[1] - a[1])[0]?.[0] ?? mezclar(fondo, tinta, 0.05);
  const boton = hex(c.boton?.fondo) ?? realce ?? tinta;
  const sobre = hex(c.boton?.tinta);
  const tenue = hex(c.tenue) ?? mezclar(tinta, fondo, 0.3);
  const radio = Number.parseFloat(c.boton?.radio ?? "");
  const r = Aspecto.safeParse({
    fondo, superficie, tinta,
    tenue: ajustarHasta(tenue, fondo, 4.5) ?? tenue,
    boton,
    sobreBoton: sobre && contraste(leerColor(sobre)!, leerColor(boton)!) >= 4.5 ? sobre : legibleSobre(boton),
    realce: realce ?? boton,
    radio: `${Math.min(999, Math.max(0, Math.round(Number.isFinite(radio) ? radio : 10)))}px`,
    ...letras,
    peso: Math.min(900, Math.max(100, Math.round((Number(c.peso) || 700) / 100) * 100)),
    centrada: c.centrada,
    titulo: c.titulo.slice(0, 90), bajada: c.bajada.slice(0, 400), llamado: c.boton && c.boton.texto.length <= 30 ? c.boton.texto : "",
  });
  return r.success ? r.data : null;
}

/** El aspecto como estilo de una web (los tres de fábrica tienen esta misma forma). */
export function temaDeAspecto(a: Aspecto): Tema {
  const oscuro = esOscuro(a.fondo);
  return {
    nombre: "Tu marca", descripcion: "", titulos: a.titulos, texto: a.texto, fondo: a.fondo, superficie: a.superficie, tinta: a.tinta, tenue: a.tenue,
    borde: mezclar(a.fondo, a.tinta, 0.14), acento: a.realce, radio: a.radio,
    propio: { boton: a.boton, sobreBoton: a.sobreBoton, peso: a.peso, banda: oscuro ? a.superficie : a.boton },
  };
}

/** Sin una página que leer: los colores y la letra de sus videos, sobre un fondo oscuro. */
export function aspectoDeVideos(d: { colores: { acento1: string }; tipografia: { titulos: string; texto: string } }): Aspecto | null {
  const realce = hex(d.colores.acento1);
  if (!realce) return null;
  const r = Aspecto.safeParse({
    fondo: "#0c0e13", superficie: "#161a22", tinta: "#f2f4f8", tenue: "#a7aebd", boton: realce, sobreBoton: legibleSobre(realce), realce,
    radio: "10px", titulos: d.tipografia.titulos, texto: d.tipografia.texto,
  });
  return r.success ? r.data : null;
}
