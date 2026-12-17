/** Fija lo que pinta el asistente «Crear escena 3D» para cada plantilla y con destino (refactor de CrearEscena3d). */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CrearEscena3d } from "@/components/escenas-3d";
import { PLANTILLAS_3D } from "@/lib/escenas3d-catalogo";

describe("CrearEscena3d (caracterización)", () => {
  it("sin plantilla", () => {
    expect(renderToStaticMarkup(createElement(CrearEscena3d, {}))).toMatchSnapshot();
  });
  for (const p of PLANTILLAS_3D) {
    it(`plantilla ${p}`, () => {
      expect(renderToStaticMarkup(createElement(CrearEscena3d, { plantilla: p }))).toMatchSnapshot();
    });
    it(`plantilla ${p} con destino`, () => {
      const destino = { proyecto: "p1", escena: "e1", numero: 2, formato: "16:9" as const, duracion: 4 };
      expect(renderToStaticMarkup(createElement(CrearEscena3d, { plantilla: p, destino }))).toMatchSnapshot();
    });
  }
});
