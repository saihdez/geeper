import { describe, expect, it } from "vitest";
import en from "../mensajes/en.json";
import es from "../mensajes/es.json";
import { conBase, esIdioma, IDIOMAS } from "../src/i18n/idiomas";

/** Todas las claves de un árbol de textos, como "a.b.c". */
function claves(arbol: object, prefijo = ""): string[] {
  return Object.entries(arbol).flatMap(([k, v]) =>
    typeof v === "object" && v !== null ? claves(v as object, `${prefijo}${k}.`) : [`${prefijo}${k}`]);
}

/** Las variables de un texto: {nombre}, y las de plural o select ({n, plural, ...}). */
function variables(texto: string): string[] {
  return [...texto.matchAll(/\{\s*([a-zA-Z_]\w*)\s*[,}]/g)].map((m) => m[1]!).sort();
}

describe("textos de la interfaz", () => {
  it("el inglés tiene las mismas claves que el español", () => {
    expect(claves(en).sort()).toEqual(claves(es).sort());
  });

  it("cada traducción usa las mismas variables que el español", () => {
    const valor = (arbol: object, clave: string) => clave.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], arbol);
    for (const c of claves(es)) {
      const ingles = valor(en, c);
      if (typeof ingles === "string") expect(variables(ingles), c).toEqual(variables(valor(es, c) as string));
    }
  });

  it("ningún texto queda vacío", () => {
    for (const arbol of [es, en]) {
      const valor = (c: string) => c.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], arbol);
      for (const c of claves(arbol)) expect(String(valor(c)).trim(), c).not.toBe("");
    }
  });
});

describe("conBase", () => {
  it("una clave que falta en el idioma se ve en español", () => {
    const base = { a: { b: "uno", c: "dos" }, d: "tres" };
    expect(conBase(base, { a: { b: "one" } })).toEqual({ a: { b: "one", c: "dos" }, d: "tres" });
  });

  it("una lista se reemplaza entera", () => {
    expect(conBase({ s: ["uno", "dos", "tres"] }, { s: ["one", "two"] })).toEqual({ s: ["one", "two"] });
  });

  it("no cambia la base", () => {
    const base = { a: { b: "uno" } };
    conBase(base, { a: { b: "one" } });
    expect(base.a.b).toBe("uno");
  });
});

describe("esIdioma", () => {
  it("acepta sólo los idiomas de la interfaz", () => {
    for (const i of IDIOMAS) expect(esIdioma(i)).toBe(true);
    for (const v of ["fr", "", "ES", undefined, 1]) expect(esIdioma(v)).toBe(false);
  });
});
