/** A11-10: la barra de avance dice de qué es al lector de pantalla. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Barra, inicial } from "@/components/comun";

describe("Barra", () => {
  it("lleva nombre: el que se le pasa o «Avance»", () => {
    expect(renderToStaticMarkup(createElement(Barra, { valor: 0.8, etiqueta: "Avance: instalando PhotoCraft" }))).toContain('aria-label="Avance: instalando PhotoCraft"');
    const html = renderToStaticMarkup(createElement(Barra, { valor: 0.5 }));
    expect(html).toContain('aria-label="Avance"');
    expect(html).toContain('aria-valuenow="50"');
  });
});

describe("Estado (UX-20)", () => {
  it("nombra los estados del proyecto sin jerga", async () => {
    const { NOMBRES } = await import("@/components/comun");
    expect(NOMBRES.qc).toBe("Falta arreglar algo");
    expect(NOMBRES.entregado).toBe("Video listo");
    for (const n of Object.values(NOMBRES)) expect(n).not.toMatch(/\b(QC|render|GPU|MPT)\b/i);
  });

  it("un avance fuera de rango no se sale: ni menos de 0 ni más de 100", () => {
    expect(renderToStaticMarkup(createElement(Barra, { valor: 1.42 }))).toContain('aria-valuenow="100"');
    const html = renderToStaticMarkup(createElement(Barra, { valor: -0.03 }));
    expect(html).toContain('aria-valuenow="0"');
    expect(html).toContain("scaleX(0)");
  });
});

describe("inicial", () => {
  it("salta la @ y los espacios, y no parte un emoji ni una letra con acento", () => {
    expect(inicial("@a")).toBe("A");
    expect(inicial("  dana ")).toBe("D");
    expect(inicial("🦊 Faros")).toBe("🦊");
    expect(inicial("👩🏽‍💻 Priya")).toBe("👩🏽‍💻");
    expect(inicial("Ólafur")).toBe("Ó");
    expect(inicial("王秀英")).toBe("王");
    expect(inicial("@")).toBe("?");
  });
});
