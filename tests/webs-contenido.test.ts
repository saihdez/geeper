import { describe, expect, it } from "vitest";
import type { Aspecto } from "@/lib/webs/aspecto";
import { acortar, Bloque, seccionesDeContenido } from "@/lib/webs/contenido";

const ASPECTO = { fondo: "#ffffff", superficie: "#f1e9da", centrada: true } as Aspecto;
const item = (titulo: string, mas: object = {}) => ({ titulo, texto: "", precio: "", sobre: "", puntos: [], imagen: null, alto: 0, ...mas });
const bloque = (titulo: string, mas: object = {}) => Bloque.parse({ fondo: "rgb(255, 255, 255)", tinta: "rgb(10, 10, 10)", portada: false, titulo, ...mas });
const leer = (...b: Bloque[]) => seccionesDeContenido(b, ASPECTO, { 0: "pagina-0.webp" }, "Escríbenos");

describe("de una página a las secciones de la web", () => {
  it("reconoce cada forma y conserva el orden", () => {
    const s = leer(
      bloque("Hola", { portada: true, imagen: 0 }),
      bloque("Cómo trabajamos", { ordenada: true, items: [item("Uno"), item("Dos"), item("Tres")] }),
      bloque("Lo que incluye", { items: [item("Ventas", { puntos: ["Caja", "Pagos"] }), item("Compras", { puntos: ["Pedidos"] })] }),
      bloque("Precios", { items: [item("Básico", { precio: "₡3.500" }), item("Pro", { precio: "₡5.000" })] }),
      bloque("Dudas", { dudas: true, items: [item("¿Cuánto tarda?", { texto: "Un día." })] }),
      bloque("¿Hablamos?"),
    );
    expect(s.map((x) => x.tipo)).toEqual(["portada", "pasos", "detalle", "precios", "preguntas", "llamado"]);
    expect(s[0]!.datos.imagenes).toEqual(["pagina-0.webp"]);
    expect(s.at(-1)!.datos.boton).toBe("Escríbenos");
  });

  it("destaca el plan más alto aunque antes haya una pieza sin título", () => {
    const [p] = leer(bloque("Precios", { items: [item("", { alto: 900 }), item("A", { precio: "₡1", alto: 500 }), item("B", { precio: "₡2", alto: 540 }), item("C", { precio: "₡3", alto: 500 })] }), bloque("Fin"));
    expect(p!.datos.items!.map((i) => !!i.destacado)).toEqual([false, true, false]);
  });

  it("pone el fondo de cada franja según sus colores", () => {
    const s = leer(bloque("A", { texto: "x", fondo: "rgb(241, 233, 218)" }), bloque("B", { texto: "x", tinta: "rgb(255, 255, 255)" }), bloque("C", { texto: "x" }), bloque("Fin"));
    expect(s.map((x) => x.fondo)).toEqual(["alterna", "oscura", "base", "oscura"]);
  });

  it("corta en una frase entera", () => {
    expect(acortar("Una frase completa. Otra que ya no cabe aquí", 30)).toBe("Una frase completa.");
  });
});
