import { describe, expect, it } from "vitest";
import { faltaAprox } from "@/components/lista-trabajos";

describe("cuánto falta", () => {
  it("no inventa un número al principio ni al final", () => {
    expect(faltaAprox(0.05, 300)).toBeNull();
    expect(faltaAprox(0.5, 5)).toBeNull();
    expect(faltaAprox(0.99, 300)).toBeNull();
  });

  it("lo dice en minutos", () => {
    expect(faltaAprox(0.8, 100)).toBe(0);
    expect(faltaAprox(0.5, 60)).toBe(1);
    expect(faltaAprox(0.25, 100)).toBe(5);
  });
});
