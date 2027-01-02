import { describe, expect, it } from "vitest";
import { esRuidoDeWhisper, modeloDictado, unirPalabras } from "@/lib/dictado";

describe("dictado", () => {
  it("junta las palabras de whisper en una frase con la puntuación pegada", () => {
    const p = ["pon", "el", "título", "más", "grande", ",", "y", "en", "azul", "."].map((text) => ({ text }));
    expect(unirPalabras(p)).toBe("Pon el título más grande, y en azul.");
    expect(unirPalabras([{ text: "¿" }, { text: "puedes" }, { text: "?" }])).toBe("¿puedes?");
    expect(unirPalabras([{ text: " " }])).toBe("");
  });

  it("reconoce lo que whisper inventa en el silencio", () => {
    expect(esRuidoDeWhisper("")).toBe(true);
    expect(esRuidoDeWhisper("¡Gracias por ver el video!")).toBe(true);
    expect(esRuidoDeWhisper("[Música]")).toBe(true);
    expect(esRuidoDeWhisper("Gracias, ahora cambia el botón")).toBe(false);
    expect(esRuidoDeWhisper("Hazlo más grande")).toBe(false);
  });

  it("prefiere el modelo small y cae al medium", () => {
    expect(modeloDictado(() => true)).toBe("small");
    expect(modeloDictado((r) => r.endsWith("ggml-medium.bin"))).toBe("medium");
    expect(modeloDictado(() => false)).toBeNull();
  });
});
