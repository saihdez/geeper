import { describe, expect, it } from "vitest";
import { fuerza, separarSonido } from "@/lib/tele-flujo";

describe("el sonido de la tele", () => {
  it("separa los dos lados aunque el trozo empiece en cualquier byte", () => {
    const b = new Uint8Array([9, 0x00, 0x40, 0x00, 0x80, 0xff, 0x7f, 0, 0]);
    const [i, d] = separarSonido(b.subarray(1));
    expect(i[0]).toBe(0.5);
    expect(d[0]).toBe(-1);
    expect(i[1]).toBeCloseTo(1, 3);
    expect(d[1]).toBe(0);
  });

  it("al 100 % suena como el original; por encima, más fuerte", () => {
    expect([0, 1, 2].map(fuerza)).toEqual([0, 1, 3]);
    expect(fuerza(1.05)).toBeGreaterThan(1);
  });
});
