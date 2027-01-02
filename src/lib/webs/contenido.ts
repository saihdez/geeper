/**
 * De lo que dice y muestra la página de una marca a las secciones de su web nueva. La página se lee en
 * contenido-web.ts; aquí sólo se decide qué forma tiene cada bloque. Puro: se prueba sin navegador.
 */
import { z } from "zod";
import { contraste, leerColor } from "../colores-marca";
import type { Aspecto } from "./aspecto";
import type { Item, Seccion } from "./esquema";

const Texto = z.string().catch("");
/** Una pieza de la página que se fotografía (una pantalla, una foto, un dibujo); null si no hay. */
const Imagen = z.number().int().nullable().catch(null);

export const Bloque = z.object({
  fondo: Texto,
  tinta: Texto,
  portada: z.boolean(),
  sobretitulo: Texto,
  titulo: Texto,
  texto: Texto,
  boton: Texto,
  alto: z.number().catch(0),
  /** Sus puntos van en una lista numerada. */
  ordenada: z.boolean().catch(false),
  /** Preguntas y respuestas (`<dl>` o `<details>`). */
  dudas: z.boolean().catch(false),
  puntos: z.array(z.string()).catch([]),
  imagen: Imagen,
  /** El fondo de la portada, si lo tiene (una imagen a todo el ancho). */
  telon: Imagen.optional(),
  items: z.array(z.object({ titulo: Texto, texto: Texto, precio: Texto, sobre: Texto, puntos: z.array(z.string()).catch([]), imagen: Imagen, alto: z.number().catch(0) })).catch([]),
});
export type Bloque = z.infer<typeof Bloque>;

const MAX_SECCIONES = 14;

/** Corta en el final de una frase o, si no hay, de una palabra. */
export function acortar(t: string, max: number): string {
  const s = t.replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const corte = s.slice(0, max);
  const frase = Math.max(corte.lastIndexOf(". "), corte.lastIndexOf("? "), corte.lastIndexOf("! "));
  if (frase > max * 0.4) return corte.slice(0, frase + 1);
  return `${s.slice(0, max - 1).replace(/\s+\S*$/, "")}…`;
}

/** «01 / 03 · Heredia» → «Heredia». */
const sinCuenta = (t: string, max: number) => acortar(t.replace(/^\d+\s*\/\s*\d+\s*·?\s*/, ""), max);

function fondoDe(b: Bloque, a: Aspecto): Seccion["fondo"] {
  const pagina = leerColor(a.fondo)!, tinta = leerColor(b.tinta);
  // Una letra que no se leería sobre el fondo de la página delata una franja de la otra polaridad.
  if (tinta && contraste(tinta, pagina) < 2.5) return "oscura";
  const suyo = leerColor(b.fondo), otro = leerColor(a.superficie)!;
  if (!suyo) return "base";
  const lejos = (x: typeof otro) => Math.abs(x.r - suyo.r) + Math.abs(x.g - suyo.g) + Math.abs(x.b - suyo.b);
  return lejos(otro) < lejos(pagina) ? "alterna" : "base";
}

const parte = (items: Bloque["items"], f: (i: Bloque["items"][number]) => boolean) => (items.length ? items.filter(f).length / items.length : 0);

type Forma = { tipo: Seccion["tipo"]; variante: string };
function formaDe(b: Bloque, ultimo: boolean): Forma | null {
  const { items } = b;
  if (items.filter((i) => i.precio).length >= 2) return { tipo: "precios", variante: "planes" };
  if (b.dudas || (items.length >= 2 && parte(items, (i) => i.titulo.endsWith("?")) > 0.6)) return items.length ? { tipo: "preguntas", variante: "plegadas" } : null;
  if (parte(items, (i) => i.puntos.length >= 1) >= 0.6 && !items.some((i) => i.imagen !== null)) {
    const puntos = items.flatMap((i) => i.puntos);
    const cortos = puntos.reduce((n, p) => n + p.length, 0) / puntos.length < 26;
    return { tipo: "detalle", variante: items.length <= 3 && cortos ? "etiquetas" : "columnas" };
  }
  if (items.some((i) => i.imagen !== null)) return { tipo: "muestra", variante: "alternada" };
  if (!items.length) {
    if (ultimo) return { tipo: "llamado", variante: "banda" };
    return b.imagen !== null || b.texto || b.puntos.length ? { tipo: "muestra", variante: "alternada" } : null;
  }
  const largo = items.reduce((n, i) => n + i.texto.length, 0) / items.length;
  if (b.ordenada && largo <= 200) return { tipo: "pasos", variante: items.length > 3 || b.alto > 1100 ? "vertical" : "fila" };
  return { tipo: "beneficios", variante: largo > 130 || items.length === 2 ? "lista" : "tarjetas" };
}

/** Las secciones de la web, en el orden de la página. `imagenes[n]` es el archivo de la foto n, si se pudo guardar. */
export function seccionesDeContenido(bloques: Bloque[], aspecto: Aspecto, imagenes: Record<number, string>, boton: string): Seccion[] {
  const foto = (n: number | null) => (n === null ? undefined : imagenes[n]);
  const usables = bloques.filter((b) => b.titulo).slice(0, MAX_SECCIONES);
  return usables.flatMap((b, n): Seccion[] => {
    const comunes = { sobretitulo: sinCuenta(b.sobretitulo, 80), titulo: acortar(b.titulo, 160), texto: acortar(b.texto, 600) };
    const id = `c${n + 1}`;
    const imagen = foto(b.imagen);
    if (b.portada) {
      return [{ id: "portada", tipo: "portada", variante: aspecto.centrada ? "centrada" : "lateral", fondo: "base", borrador: true, datos: { ...comunes, boton: boton || acortar(b.boton, 30), ...(imagen ? { imagenes: [imagen] } : {}), ...(foto(b.telon ?? null) ? { telon: foto(b.telon ?? null) } : {}) } }];
    }
    const forma = formaDe(b, n === usables.length - 1);
    if (!forma) return [];
    const base = { id, ...forma, fondo: forma.tipo === "llamado" ? ("oscura" as const) : fondoDe(b, aspecto), borrador: true };
    if (forma.tipo === "llamado") return [{ ...base, datos: { titulo: comunes.titulo, texto: comunes.texto, boton } }];
    const conTitulo = b.items.filter((i) => i.titulo).slice(0, 12);
    const items: Item[] = conTitulo.map((i) => ({
      titulo: acortar(i.titulo, 160),
      texto: acortar(i.texto, 600),
      ...(i.precio || i.sobre ? { etiqueta: i.precio ? acortar(i.precio, 60) : sinCuenta(i.sobre, 60) } : {}),
      ...(i.puntos.length ? { puntos: i.puntos.slice(0, 40).map((p) => acortar(p, 160)) } : {}),
      ...(foto(i.imagen) ? { imagen: foto(i.imagen) } : {}),
    }));
    if (forma.tipo === "precios") {
      const altos = conTitulo.map((i) => i.alto), alto = Math.max(...altos);
      // La página resalta un plan haciéndolo más alto que los demás.
      if (altos.filter((x) => x > alto - 12).length === 1) items[altos.indexOf(alto)]!.destacado = true;
      return [{ ...base, datos: { ...comunes, boton: acortar(b.boton, 30) || boton, items } }];
    }
    if (items.length) return [{ ...base, datos: { ...comunes, items } }];
    const sola: Item = { titulo: "", texto: "", ...(b.puntos.length ? { puntos: b.puntos.slice(0, 12).map((p) => acortar(p, 160)) } : {}), ...(imagen ? { imagen } : {}) };
    return [{ ...base, datos: { ...comunes, items: [sola] } }];
  });
}
