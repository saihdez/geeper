import { describe, expect, it } from "vitest";
import { FRANJA_TELE, medidasTele } from "@/lib/ventana-tele";

describe("la ventana de la tele", () => {
  it.each([[1440, 870], [1920, 1040], [2560, 1400], [3440, 1400], [1080, 1880]])("en %i×%i cabe entera y la imagen queda 16:9", (availWidth, availHeight) => {
    const m = medidasTele({ availWidth, availHeight });
    expect(m.ancho).toBeLessThanOrEqual(availWidth);
    expect(m.alto).toBeLessThan(availHeight);
    expect(m.ancho / (m.alto - FRANJA_TELE)).toBeCloseTo(16 / 9, 1);
    expect(m.x).toBeGreaterThanOrEqual(0);
    expect(m.y).toBeGreaterThanOrEqual(0);
  });

  it("en un segundo monitor se abre en ese monitor", () => {
    expect(medidasTele({ availWidth: 1920, availHeight: 1040, availLeft: 1440, availTop: 25 }).x).toBeGreaterThan(1440);
  });
});
