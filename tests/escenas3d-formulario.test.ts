import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { PLANTILLAS_3D } from "@/lib/escenas3d-catalogo";
import { CrearEscena3d } from "@/components/escenas-3d";

vi.mock("@/components/use-perfil", () => ({ usePerfil: () => ({ perfil: null }) }));
vi.mock("@/components/selector-modelo", () => ({ SelectorModelo: () => null }));
vi.mock("@/components/comun", async (original) => ({
  ...(await original<typeof import("@/components/comun")>()),
  useSondeo: () => ({ datos: null }),
  useGuardeAntes: () => ({ guardado: true, idFalta: "aviso" }),
}));

it("al entrar ofrece siete formas por página y espera la selección", () => {
  const html = renderToStaticMarkup(createElement(CrearEscena3d));
  expect(html.match(/<video /g)).toHaveLength(7);
  expect(html).toContain("Siguiente");
  expect(html).not.toContain("boton-primario");
});

it.each(PLANTILLAS_3D)("campos, aviso y acción inicial de %s", (plantilla) => {
  const html = renderToStaticMarkup(createElement(CrearEscena3d, { plantilla }));
  const ajustes = html.split("</fieldset>").slice(1).join("");
  expect(ajustes).toMatchSnapshot();
  expect({
    campos: ajustes.match(/<input [^>]*>/g)?.map(campo => campo.replace(/ class="[^"]*"/g, "")),
    accion: html.match(/<button [^>]*boton-primario.*$/)?.[0].replace(/<[^>]+>/g, ""),
  }).toMatchSnapshot();
});

it("desde el editor usa la escena de destino", () => {
  const html = renderToStaticMarkup(createElement(CrearEscena3d, {
    plantilla: "fondo", destino: { proyecto: "p", escena: "e", numero: 7, formato: "16:9", duracion: 6 },
  }));
  expect(html.match(/<button [^>]*boton-primario.*$/)?.[0].replace(/<[^>]+>/g, "")).toMatchSnapshot();
});
