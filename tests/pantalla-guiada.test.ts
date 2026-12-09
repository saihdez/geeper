import { describe, expect, it } from "vitest";
import { estadoGuiado, unirFalta } from "@/lib/guiada";

describe("pantalla guiada", () => {
  it("el botón se apaga y nombra lo que falta", () => {
    const e = estadoGuiado(["el tema", "la forma"], "Crear el video");
    expect(e.listo).toBe(false);
    expect(e.mensaje).toBe("Falta: el tema y la forma");
    expect(e.etiqueta).toBe("Falta el tema");
  });
  it("se enciende al completar lo obligatorio", () => {
    expect(estadoGuiado([], "Crear el video")).toEqual({ listo: true, mensaje: null, etiqueta: "Crear el video" });
  });
  it("mientras trabaja no se puede pulsar otra vez", () => {
    expect(estadoGuiado([], "Crear", true).listo).toBe(false);
  });
  it("une con comas y «y»", () => {
    expect(unirFalta(["a", "b", "c"])).toBe("a, b y c");
    expect(unirFalta([])).toBe("");
  });
});
