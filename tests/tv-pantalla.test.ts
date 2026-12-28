/** «Televisor» pintada: sin lista se explica qué hacer y con una lista guardada se ven sus canales por grupo. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { Tv } from "@/components/tv";

const LISTA = [
  "#EXTM3U",
  '#EXTINF:-1 group-title="Deportes",Un Canal',
  "https://ejemplo.mx/deportes/a.m3u8",
  "#EXTINF:-1,Canal sin grupo",
  "http://ejemplo.mx/libre/index.ts",
].join("\n");

let guardada = "";
vi.mock("@/components/use-recordar", () => ({ useRecordar: () => [guardada, () => {}] }));
function pintar(lista: string) {
  guardada = lista;
  return renderToStaticMarkup(createElement(Tv));
}

it("sin lista explica qué hacer y deja elegir un archivo", () => {
  const html = pintar("");
  expect(html).toContain("Todavía no hay ninguna lista de canales en este navegador.");
  expect(html).toContain("Elegir un archivo");
  expect(html).toContain('accept=".m3u,.m3u8,text/plain"');
});

it("con la lista guardada se ven los canales por grupo y su link", () => {
  const html = pintar(LISTA);
  expect(html).toContain("2 canales");
  expect(html).toContain("Deportes");
  expect(html).toContain("Sin grupo");
  expect(html).toContain("Un Canal");
  expect(html).toContain("https://ejemplo.mx/deportes/a.m3u8");
});

it("con una lista guardada se ofrece quitarla, y sin texto no aparece ese botón", () => {
  expect(pintar(LISTA)).toContain("Quitar la lista");
  expect(pintar("")).not.toContain("Quitar la lista");
});
