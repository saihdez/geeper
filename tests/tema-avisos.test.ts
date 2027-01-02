import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { avisoDeTrabajo, esMasNueva } from "@/lib/avisos";
import { leerTema, SCRIPT_TEMA, temaVisible } from "@/lib/tema";

describe("modo claro u oscuro", () => {
  it("entiende lo guardado y sigue al sistema en automático", () => {
    expect(leerTema(null)).toBe("oscuro");
    expect(leerTema("claro")).toBe("claro");
    expect(leerTema("rosa")).toBe("oscuro");
    expect(temaVisible("automatico", true)).toBe("claro");
    expect(temaVisible("automatico", false)).toBe("oscuro");
    expect(temaVisible("oscuro", true)).toBe("oscuro");
  });

  it("el script de antes de pintar es JavaScript válido y no rompe sin almacenamiento", () => {
    expect(() => new Function(SCRIPT_TEMA)).not.toThrow();
  });

  it("el modo claro invierte la paleta y deja en blanco lo que va sobre el azul", () => {
    const css = fs.readFileSync("src/app/tema-claro.css", "utf8");
    expect(css).toMatch(/html\[data-tema="claro"\][^{]*\{[^}]*--color-white: #1d1d1f/);
    expect(css).toMatch(/--color-amber-300: oklch\(/);
    expect(css).toMatch(/bg-\[#0a84ff\][^{]*\{[^}]*--color-white: #fff/);
  });
});

describe("avisos de la campana", () => {
  const base = { id: "t1", nombre: "Crear el video", terminado: "2026-12-15T10:00:00Z", error: null, proyecto: { id: "p1", nombre: "Mi video" } };
  it("avisa lo terminado, lo fallido y lo interrumpido, no lo demás", () => {
    expect(avisoDeTrabajo({ ...base, estado: "hecho" })).toMatchObject({ tipo: "ok", enlace: "/proyectos/p1", texto: "Terminó: Crear el video de «Mi video»." });
    expect(avisoDeTrabajo({ ...base, estado: "fallido", error: "Sin espacio" })?.tipo).toBe("error");
    expect(avisoDeTrabajo({ ...base, estado: "interrumpido" })?.texto).toMatch(/volver a lanzar/);
    expect(avisoDeTrabajo({ ...base, estado: "cancelado" })).toBeNull();
  });
  it("compara versiones", () => {
    expect(esMasNueva("0.25.0", "0.24.9")).toBe(true);
    expect(esMasNueva("0.24.1", "0.24.1")).toBe(false);
  });
});
