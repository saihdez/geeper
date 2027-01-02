import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { PestanaPrelanzamiento } from "@/components/anuncios/prelanzamiento";
import type { Ctx } from "@/components/anuncios/campana";

vi.mock("@/components/selector-modelo", () => ({ SelectorModelo: () => null }));
// Al pintar sin navegador, simula el estado tras la carga de la campaña.
const iniciales = vi.hoisted(() => [] as unknown[]);
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return { ...react, useState: (valor: unknown) => react.useState(iniciales.length ? iniciales.shift() : valor) };
});

const ctx = { id: "prueba", datos: { brief: { producto: "Café", audiencia: "Vecinos" } } } as Ctx;
const pintar = () => renderToStaticMarkup(createElement(PestanaPrelanzamiento, { ctx }));

it("espera el borrador antes de mostrar los números", () => {
  expect(pintar()).not.toContain("<input");
});

it("combina la encuesta y los precios válidos del panel sin quitar compradores del recuento", () => {
  const comprador = { perfil: "Vecina", decision: "compra", razon: "Cerca" };
  const compradores = [
    { ...comprador, precios: { muyBarato: 2, ganga: 4, caro: 7, muyCaro: 10 } },
    { ...comprador, precios: null },
    { ...comprador, precios: { muyBarato: 6, ganga: 3, caro: 7, muyCaro: 10 } },
  ];
  const borrador = { unidad: "taza", precio: "6,5", planPorDia: "20", capacidadPorDia: "", diasPorMes: "30", variables: [], fijos: [], arranque: [] };
  iniciales.push({ panel: { compradores } }, null, borrador, "2,4,7,10\n3,5,8,12\n1,4,6,9\n2,5,7,10");
  const html = pintar();
  expect(html).toContain('value="6,5"');
  expect(html).toContain("Con 5 respuestas (2 descartadas");
  expect(html).toContain("Tu precio");
  expect(html.match(/Vecina/g)).toHaveLength(3);
  expect(html).toContain("<table");
});
