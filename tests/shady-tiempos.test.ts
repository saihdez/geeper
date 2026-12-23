import { describe, expect, it } from "vitest";
import { MUESTRAS, mediana, segundosDesde, sumarTiempo } from "@/servicios/shady/tiempos";

describe("cuánto suele tardar ShadyAI", () => {
  it("estima con la mediana, sin que una vuelta rara la mueva", () => {
    expect(mediana([])).toBeUndefined();
    expect(mediana([30, 32, 600])).toBe(32);
    expect(mediana([10, 20])).toBe(15);
    expect(mediana([0, -5, Number.NaN, 40])).toBe(40);
  });

  it("guarda sólo las últimas duraciones de cada modelo", () => {
    let t: Record<string, number[]> = {};
    for (let i = 1; i <= MUESTRAS + 3; i++) t = sumarTiempo(t, "auto", i);
    expect(t.auto).toHaveLength(MUESTRAS);
    expect(t.auto![0]).toBe(4);
    expect(sumarTiempo(t, "local", 0)).toBe(t);
  });

  it("cuenta los segundos desde que empezó", () => {
    expect(segundosDesde("2026-12-16T10:00:00Z", Date.parse("2026-12-16T10:01:05Z"))).toBe(65);
    expect(segundosDesde(undefined)).toBe(0);
    expect(segundosDesde("no es fecha")).toBe(0);
  });
});
