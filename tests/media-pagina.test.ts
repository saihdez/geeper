import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ filas: null as object[] | null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/components/comun", async (original) => ({
  ...(await original<object>()),
  useSondeo: (url: string) => ({ datos: url === "/api/media" ? s.filas : null, error: null, recargar: async () => {} }),
}));
// Las tarjetas de «Música» y Spotify están siempre; aquí se cuentan las del catálogo.
vi.mock("@/components/apps-musica", () => ({ AppsDeMusica: () => null }));

import { Administrar, Media } from "@/components/media";

type Props = Parameters<typeof Administrar>[0];
const fila = (mas: Partial<Props["a"]> = {}) => ({
  app: "photocraft", nombre: "PhotoCraft", accion: "Editar una foto", que: "", comoA: "", grupo: "Imagen y diseño", version: "0.3.0", release: "http://r",
  instalada: null, versiones: [], ultima: null, instalacion: null, ...mas,
}) as Props["a"];
const x = { abrirApps: "dentro", fijada: false, oculta: false, faltan: [], guarde: {}, inicio: {} } as unknown as Props["x"];
const administrar = (mas: Partial<Props["a"]>) => renderToStaticMarkup(createElement(Administrar, { a: fila(mas), x }));

beforeEach(() => { s.filas = null; });

it("mientras carga no dice que no hay apps", () => {
  const html = renderToStaticMarkup(createElement(Media));
  expect(html).toContain("Cargando");
  expect(html).not.toContain("<li");
  expect(html).not.toContain("py-10 text-center");
});

it("muestra una tarjeta por app y sin apps explica por qué está vacía", () => {
  s.filas = [fila(), fila({ app: "wordcraft", nombre: "WordCraft", grupo: "Documentos" })];
  expect(renderToStaticMarkup(createElement(Media)).match(/<li/g)).toHaveLength(2);
  s.filas = [];
  expect(renderToStaticMarkup(createElement(Media))).toContain("py-10 text-center");
});

it("Administrar: sin instalar no ofrece abrirla ni volver a otra versión", () => {
  const html = administrar({});
  expect(html).not.toContain("<select");
  expect(html).not.toContain("/craft/photocraft/index.html");
});

it("Administrar: instalada ofrece actualizar, volver atrás y elegir dónde se abre", () => {
  const html = administrar({ instalada: "0.2.0", versiones: ["0.1.0", "0.2.0"], ultima: { version: "0.3.0", fecha: "2026-12-01", url: "http://u", notas: "" } });
  expect(html).toContain("<select");
  expect(html).toContain("/craft/photocraft/index.html");
  expect(html).toMatch(/<button[^>]*>[^<]*0\.3\.0/);
  expect(html).toMatch(/<button[^>]*>[^<]*0\.1\.0/);
  expect(administrar({ instalada: "0.2.0", soloVentana: true })).not.toContain("<select");
});
