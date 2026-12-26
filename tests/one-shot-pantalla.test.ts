/** «One-shot», pintada al entrar: dos textos vacíos, vertical y 5 s ya elegidos, y la música opcional. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { PaginaOneShot } from "@/components/one-shot";
import { ANIMOS } from "@/lib/animos-musica";
import es from "../mensajes/es.json";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

it("al entrar pide los dos textos y trae lo demás elegido", () => {
  const html = renderToStaticMarkup(createElement(PaginaOneShot));
  expect(html.match(/<textarea/g)).toHaveLength(2);
  expect(html.match(/checked=""/g)).toHaveLength(2);
  expect(html).toMatch(/checked=""\/>Vertical 9:16/);
  expect(html).toMatch(/checked=""\/>5 segundos/);
  expect(html).toContain('<option value="" selected="">Sin música');
  expect(html).toMatch(/<button class="boton boton-primario" disabled=""[^>]*>Crear el clip/);
  expect(html).toContain("qué se ve y cómo se mueve");
});

it("cada ánimo de la música tiene su texto", () => {
  expect(Object.keys(es.oneShot.animos)).toEqual(Object.keys(ANIMOS));
});
