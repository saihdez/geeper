import { describe, expect, it } from "vitest";
import { MARGEN, aFraccion, aPixeles, leerFraccion, lugarPanel } from "@/lib/posicion-flotante";

const p = { ancho: 1440, alto: 900 };

describe("posición del asistente", () => {
  it("ida y vuelta entre px y fracción", () => {
    const f = aFraccion({ x: 700, y: 400 }, p, 48);
    const pt = aPixeles(f, p, 48);
    expect(pt.x).toBeCloseTo(700);
    expect(pt.y).toBeCloseTo(400);
  });

  it("no deja el botón fuera de la pantalla", () => {
    expect(aPixeles(aFraccion({ x: -500, y: 5000 }, p, 48), p, 48)).toEqual({ x: MARGEN, y: 900 - 48 - MARGEN });
  });

  it("sigue en el mismo rincón si la ventana se achica", () => {
    const f = aFraccion({ x: 1440 - 48 - MARGEN, y: MARGEN }, p, 48);
    expect(aPixeles(f, { ancho: 390, alto: 800 }, 48)).toEqual({ x: 390 - 48 - MARGEN, y: MARGEN });
  });

  it("lee lo guardado y descarta lo raro", () => {
    expect(leerFraccion('{"fx":0.5,"fy":2}')).toEqual({ fx: 0.5, fy: 1 });
    expect(leerFraccion("no")).toBeNull();
    expect(leerFraccion('{"fx":"a","fy":1}')).toBeNull();
    expect(leerFraccion(null)).toBeNull();
  });

  it("abre el panel hacia dentro de la pantalla", () => {
    const panel = { ancho: 400, alto: 576 };
    // Abajo a la derecha: el panel va arriba y alineado a la derecha.
    const a = lugarPanel({ x: 1376, y: 836 }, 48, panel, p);
    expect(a.x + panel.ancho).toBe(1424);
    expect(a.y + panel.alto).toBeLessThanOrEqual(836);
    // Arriba a la izquierda: va abajo.
    const b = lugarPanel({ x: 16, y: 16 }, 48, panel, p);
    expect(b).toEqual({ x: 16, y: 76 });
    // Siempre dentro, aunque no quepa entero arriba o abajo.
    const c = lugarPanel({ x: 700, y: 430 }, 48, panel, p);
    expect(c.y).toBeGreaterThanOrEqual(MARGEN);
    expect(c.y + panel.alto).toBeLessThanOrEqual(900 - MARGEN);
  });
});
