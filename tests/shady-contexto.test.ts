import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { guardarNivel, nivelActivo, SelectorNivelModelo, validarPegado } from "@/components/shady-contexto";
import { MAX_BYTES } from "@/lib/shady/contexto";

afterEach(() => vi.unstubAllGlobals());

describe("SelectorNivelModelo", () => {
  it("ofrece tres niveles comunes y el nivel especial de cada modelo", () => {
    const selector = (modelo: string) => renderToStaticMarkup(createElement(SelectorNivelModelo, { modelo, nivel: "high" }));
    const codex = selector("chatgpt:gpt-a");
    for (const nombre of ["Nivel automático", "Bajo", "Medio", "Alto", "Muy alto"]) expect(codex).toContain(nombre);
    expect(codex).not.toContain("Máximo");
    expect(selector("opus")).toContain("Máximo");
    expect(selector("sonnet")).not.toContain("Máximo");
  });

  it("guarda por modelo, comparte el nivel entre las barras y permite volver al automático", () => {
    const memoria = new Map<string, string>();
    vi.stubGlobal("window", new EventTarget());
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => memoria.get(k),
      setItem: (k: string, v: string) => memoria.set(k, v),
      removeItem: (k: string) => memoria.delete(k),
    });
    guardarNivel("opus", "max");
    expect(nivelActivo("claude:opus")).toBe("max");
    expect(nivelActivo("sonnet")).toBeUndefined();
    guardarNivel("chatgpt:gpt-a", "medium");
    guardarNivel("claude:opus", undefined);
    expect(nivelActivo("opus")).toBeUndefined();
    expect(nivelActivo("chatgpt:gpt-a")).toBe("medium");
    expect(memoria.size).toBe(1);
  });
});

describe("pegado de imágenes", () => {
  const png = { type: "image/png", size: MAX_BYTES };
  it("deja pasar el texto y acepta tres imágenes en el límite", () => {
    expect(validarPegado([], 0)).toBeNull();
    expect(validarPegado([png, { ...png, type: "image/jpeg" }, { ...png, type: "image/webp" }], 0)).toBeNull();
  });
  it("rechaza el lote si hay un archivo incompatible, vacío o demasiado grande", () => {
    for (const type of ["image/gif", "text/plain", "image/svg+xml", ""]) {
      expect(validarPegado([png, { ...png, type }], 0)).toContain("PNG");
    }
    expect(validarPegado([{ ...png, size: 0 }], 0)).toBeTruthy();
    expect(validarPegado([{ ...png, size: MAX_BYTES + 1 }], 0)).toContain("4,5 MB");
    expect(validarPegado([png, png], 2)).toContain("3 imágenes");
  });
});
