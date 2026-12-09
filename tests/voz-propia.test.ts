import { describe, expect, it } from "vitest";
import { elegirTramo, extensionValida, type PalabraHablada } from "@/lib/voz-propia";

/** Palabras de 0,3 s pegadas a partir de `ini`. */
const frase = (texto: string, ini: number, p = 0.95): PalabraHablada[] =>
  texto.split(" ").map((t, i) => ({ text: t, start: ini + i * 0.3, end: ini + i * 0.3 + 0.28, p }));

describe("elegirTramo", () => {
  it("junta frases pegadas hasta el máximo y devuelve su texto", () => {
    const ps = [...frase("hola a todos bienvenidos al canal.", 1), ...frase("hoy les cuento algo muy curioso de verdad", 3.0)];
    const t = elegirTramo(ps, 20, 3)!;
    expect(t.texto).toBe("hola a todos bienvenidos al canal. hoy les cuento algo muy curioso de verdad");
    expect(t.desde).toBeLessThan(1);
  });

  it("no cruza una pausa larga ni pasa del máximo", () => {
    const ps = [...frase("uno dos tres cuatro cinco seis siete ocho nueve diez once doce", 0), ...frase("trece catorce quince dieciséis diecisiete", 10)];
    const t = elegirTramo(ps, 20, 3)!;
    expect(t.hasta - t.desde).toBeLessThanOrEqual(20);
    expect(t.texto.startsWith("uno")).toBe(true);
    expect(t.texto).not.toContain("trece");
  });

  it("salta las frases que whisper dudó", () => {
    const ps = [...frase("esto es ruido raro", 0, 0.2), ...frase("y esto sí se entiende bien, claro", 3)];
    expect(elegirTramo(ps, 20, 1)!.texto).toBe("y esto sí se entiende bien, claro");
  });

  it("devuelve null si no hay suficiente voz seguida", () => {
    expect(elegirTramo(frase("hola hola", 0), 20, 6)).toBeNull();
    expect(elegirTramo([], 20, 6)).toBeNull();
  });
});

describe("extensionValida", () => {
  it("acepta audio y video comunes y rechaza lo demás", () => {
    expect(extensionValida("mi voz.M4A")).toBe(true);
    expect(extensionValida("entrevista.mp4")).toBe(true);
    expect(extensionValida("documento.pdf")).toBe(false);
  });
});
