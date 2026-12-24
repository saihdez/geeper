/** «Descríbelo y lo armo»: una descripción sin cifras no puede dejar el formulario sin filas (se caía la página). */
import { expect, it } from "vitest";
import { ajustesDescritos } from "@/components/escenas-3d";

const descrita = (datos: { etiqueta: string; valor: number }[]) => ({ plantilla: "texto", texto: "Hola", datos, explicacion: "Un título", origen: "reglas" }) as unknown as Parameters<typeof ajustesDescritos>[0];

it("sin cifras deja las filas como estaban", () => {
  const filas = { datos: [{ etiqueta: "", valor: "" }] };
  expect({ ...filas, ...ajustesDescritos(descrita([])) }.datos).toEqual(filas.datos);
});

it("con cifras las pasa a texto para poder editarlas", () => {
  expect(ajustesDescritos(descrita([{ etiqueta: "Enero", valor: 12 }])).datos).toEqual([{ etiqueta: "Enero", valor: "12" }]);
});
