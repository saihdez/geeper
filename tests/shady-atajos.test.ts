import { describe, expect, it } from "vitest";
import { atajosDe, pedidoSinAtajos } from "@/servicios/shady/atajos";

const parche = (archivo: string, lineas: string[], borrado = false) =>
  [`diff --git a/${archivo} b/${archivo}`, "index 1..2 100644", `--- a/${archivo}`, borrado ? "+++ /dev/null" : `+++ b/${archivo}`, "@@ -10,3 +10,4 @@ algo", ...lineas].join("\n");
const clases = (d: string) => atajosDe(d).map((a) => a.clase);
const SALTADA = "  it." + "skip(\"suma\", () => {";
const CALLADA = "// @ts-" + "ignore";

describe("atajos en los cambios de una tarea", () => {
  it("encuentra la prueba saltada y el error callado, con su línea", () => {
    expect(atajosDe([parche("tests/a.test.ts", [" const x = 1;", `+${SALTADA}`]), parche("src/a.ts", [`+${CALLADA}`])].join("\n"))).toEqual([
      { clase: "prueba-saltada", archivo: "tests/a.test.ts", linea: 11, texto: SALTADA.trim() },
      { clase: "error-callado", archivo: "src/a.ts", linea: 10, texto: CALLADA },
    ]);
  });

  it("cuenta las pruebas borradas, también si se fue el archivo entero", () => {
    expect(atajosDe(parche("tests/a.test.ts", ['-it("uno", () => {', '-  test("dos", () => {'], true))).toEqual([{ clase: "prueba-borrada", archivo: "tests/a.test.ts", texto: "2" }]);
  });

  it("no avisa si algo sólo se movió de archivo", () => {
    const mudanza = [parche("tests/a.test.ts", ['-it("uno", () => {', `-${SALTADA}`]), parche("tests/b.test.ts", ['+it("uno", () => {', `+${SALTADA}`])].join("\n");
    expect(atajosDe(mudanza)).toEqual([]);
  });

  it("ve una regla apagada y un catch vacío, y deja pasar lo normal", () => {
    expect(clases(parche("eslint.config.mjs", ['+  "no-console": "off",']))).toEqual(["regla-apagada"]);
    expect(clases(parche("src/a.ts", ["+try { x(); } catch {}"]))).toEqual(["error-callado"]);
    expect(clases(parche("src/a.ts", ["+try { x(); } catch { /* todavía no existe */ }", '+const modo = "off";', "+it.each([1])"]))).toEqual([]);
    expect(clases(parche("docs/GUIA.md", [`+Nunca uses ${CALLADA}`]))).toEqual([]);
    expect(clases(parche("tests/a.test.ts", ['+it.skipIf(!gpu)("con tarjeta", () => {']))).toEqual([]);
  });

  it("no mira código copiado de otros ni comprimido", () => {
    expect(atajosDe([parche("public/dibujos/x.js", ["+try{a()}catch{}"]), parche("src/a.ts", [`+${"a();".repeat(120)}try{a()}catch{}`])].join("\n"))).toEqual([]);
  });

  it("no se confunde con una línea quitada que empieza con guiones", () => {
    expect(atajosDe(parche("src/a.ts", ["--- a/otro.ts", `+${CALLADA}`]))).toMatchObject([{ archivo: "src/a.ts", linea: 10 }]);
  });

  it("con el diff recortado no afirma que se borraron pruebas", () => {
    expect(atajosDe(`${parche("tests/a.test.ts", ['-it("uno", () => {'])}\n[…recortado]`)).toEqual([]);
  });

  it("el pedido lleva dónde está cada uno", () => {
    expect(pedidoSinAtajos(atajosDe(parche("src/a.ts", [`+${CALLADA}`])))).toContain("src/a.ts:10");
  });
});
