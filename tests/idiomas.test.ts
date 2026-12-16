import { describe, expect, it } from "vitest";
import en from "../src/i18n/mensajes-en";
import es from "../src/i18n/mensajes-es";
import { conBase, esIdioma, IDIOMAS } from "../src/i18n/idiomas";

/** Todas las claves de un árbol de textos, como "a.b.c". */
function claves(arbol: object, prefijo = ""): string[] {
  return Object.entries(arbol).flatMap(([k, v]) =>
    typeof v === "object" && v !== null ? claves(v as object, `${prefijo}${k}.`) : [`${prefijo}${k}`]);
}

/**
 * Las variables de un texto ICU: {nombre} y las de plural o select ({n, plural, ...}), también las que van
 * dentro de una opción. El texto de las opciones ({failed}, {# videos}) no cuenta como variable.
 */
function variables(texto: string): string[] {
  const nombres = new Set<string>();
  let i = 0;
  /** Lee un mensaje hasta la llave que cierra el nivel (o el final). */
  const mensaje = () => {
    while (i < texto.length && texto[i] !== "}") {
      if (texto[i] === "{") argumento();
      else i++;
    }
  };
  /** Lee «{nombre}» o «{nombre, tipo, opciones}» desde la llave que abre. */
  const argumento = () => {
    i++;
    const fin = texto.slice(i).search(/[,}]/);
    const nombre = texto.slice(i, i + fin).trim();
    nombres.add(nombre);
    i += fin;
    if (texto[i] === ",") {
      const tipo = /^,\s*(\w+)\s*/.exec(texto.slice(i))!;
      i += tipo[0].length;
      if (["plural", "select", "selectordinal"].includes(tipo[1]!)) {
        i++; // la coma antes de las opciones
        while (i < texto.length && texto[i] !== "}") {
          if (texto[i] === "{") {
            i++;
            mensaje();
            i++;
          } else i++;
        }
      } else while (i < texto.length && texto[i] !== "}") i++;
    }
    i++;
  };
  mensaje();
  return [...nombres].sort();
}

describe("variables de un texto", () => {
  it("lee las de las opciones y no confunde el texto de una opción con una variable", () => {
    expect(variables("Hola {nombre}")).toEqual(["nombre"]);
    expect(variables("{n, plural, one {# video} other {# videos de {canal}}}")).toEqual(["canal", "n"]);
    expect(variables("{estado, select, fallido {failed} other {didn't finish}}")).toEqual(["estado"]);
    expect(variables("<b>{v}</b> {n, selectordinal, one {#st} other {#th}}")).toEqual(["n", "v"]);
  });
});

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

describe("claves", () => {
  it("ninguna lleva punto: next-intl lo usa para separar los niveles", () => {
    const conPunto = (arbol: object): string[] => Object.entries(arbol).flatMap(([k, v]) =>
      [...(k.includes(".") ? [k] : []), ...(typeof v === "object" && v !== null && !Array.isArray(v) ? conPunto(v as object) : [])]);
    expect(conPunto(es)).toEqual([]);
    expect(conPunto(en)).toEqual([]);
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
