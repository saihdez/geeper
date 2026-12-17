import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import * as ajustes from "@/components/media-ajustes";
import * as piezas from "@/components/media-piezas";

/** createElement con los hijos aparte (las props de estas piezas piden `children`). */
const h = createElement as (tipo: unknown, props: object | null, ...hijos: unknown[]) => ReactElement;

describe("piezas de los ajustes", () => {
  it("media-ajustes sigue ofreciendo las mismas piezas", () => {
    for (const k of ["BOTON", "Caja", "Dato", "Fila", "Interruptor", "Lateral"] as const) expect(ajustes[k]).toBe(piezas[k]);
    expect(piezas.BOTON).toBe("boton shrink-0");
  });

  it("la fila muestra el título, la ayuda y lo de la derecha", () => {
    const html = renderToStaticMarkup(h(piezas.Fila, { titulo: "Avisos", ayuda: "Te aviso al terminar" }, h("span", null, "x")));
    expect(html).toContain("<p class=\"font-medium\">Avisos</p>");
    expect(html).toContain("Te aviso al terminar");
    expect(html).toContain("<span>x</span>");
  });

  it("el interruptor dice si está prendido", () => {
    const prendido = renderToStaticMarkup(createElement(piezas.Interruptor, { activo: true, cambiar: () => {}, etiqueta: "Previas" }));
    expect(prendido).toContain("role=\"switch\"");
    expect(prendido).toContain("aria-checked=\"true\"");
    expect(prendido).toContain("aria-label=\"Previas\"");
  });

  it("la caja sólo pone título si lo tiene", () => {
    expect(renderToStaticMarkup(h(piezas.Caja, { titulo: "Apps" }, "a"))).toContain("<h2 class=\"titulo-grupo px-4\">Apps</h2>");
    expect(renderToStaticMarkup(h(piezas.Caja, null, "a"))).not.toContain("<h2");
  });
});
