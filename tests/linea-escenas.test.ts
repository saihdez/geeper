import { describe, expect, it } from "vitest";
import * as linea from "@/lib/linea";
import * as escenas from "@/lib/linea-escenas";

describe("línea de escenas aparte de los subtítulos", () => {
  it("linea.ts sigue ofreciendo lo mismo", () => {
    for (const k of ["ENTRADA", "duracionEscenas", "escenasEnLinea", "tramoDe", "tramosDeVoz"] as const) expect(linea[k]).toBe(escenas[k]);
    expect(escenas.ENTRADA).toBe(0.3);
  });

  it("tramoDe encuentra el tramo o da -1", () => {
    const tramos = [{ inicio: 0, fin: 1, enEscena: 0 }, { inicio: 2, fin: 3, enEscena: 1 }];
    expect(escenas.tramoDe(tramos, 0.5)).toBe(0);
    expect(escenas.tramoDe(tramos, 2.5)).toBe(1);
    expect(escenas.tramoDe(tramos, 1.5)).toBe(-1);
  });
});
