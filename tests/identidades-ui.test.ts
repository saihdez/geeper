import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { EditorPlantilla } from "@/components/editor-plantilla";
import { PLANTILLAS_INICIALES } from "@/lib/plantillas";

it("Marca y Colores se abren por separado y empiezan plegadas", () => {
  const fila = { ...PLANTILLAS_INICIALES[1]!, usos: 1, logoRuta: null };
  const html = renderToStaticMarkup(createElement(EditorPlantilla, { fila, alGuardar() {}, alCerrar() {} }));
  for (const titulo of ["Marca", "Colores"]) {
    expect(html).toMatch(new RegExp(`<details(?![^>]*\\bopen\\b)[^>]*><summary[^>]*>${titulo}</summary>`));
  }
});
