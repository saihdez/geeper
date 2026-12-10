import { describe, expect, it } from "vitest";
import { compilar } from "@/lib/compilador";
import { aplicarEdicion } from "@/lib/ediciones";
import { PLANTILLAS_INICIALES } from "@/lib/plantillas";
import { alPulso, golpesDe, pulsosConBucle } from "@/lib/pulsos";
import { proyectoDePrueba } from "./fixtures";

const plantilla = PLANTILLAS_INICIALES[0]!.datos;
/** Un pulso cada medio segundo (120 pulsos por minuto). */
const pulsos = Array.from({ length: 20 }, (_, i) => i * 0.5);
const html = (p = proyectoDePrueba(), b: number[] = pulsos) => compilar(p, plantilla, "/m.wav", "/p", {}, {}, b).html;

describe("la imagen sigue la música", () => {
  it("golpes cada 4 o cada 2 pulsos, nunca más de 3 por segundo ni sobre la tarjeta final", () => {
    expect(golpesDe(pulsos, "suave", 9)).toEqual([2, 4, 6, 8]);
    expect(golpesDe(pulsos, "marcada", 4)).toEqual([1, 2, 3]);
    const rapidos = Array.from({ length: 40 }, (_, i) => 0.1 + i * 0.1);
    const g = golpesDe(rapidos, "marcada", 9);
    g.slice(1).forEach((t, i) => expect(t - g[i]!).toBeGreaterThanOrEqual(0.34));
  });

  it("una música corta se repite y sus pulsos también", () => {
    expect(pulsosConBucle([0.5, 1.5], 1, 2, 5)).toEqual([0.5, 1.5, 2.5, 3.5, 4.5]);
  });

  it("un texto se mueve al pulso sólo si está a 0,15 s o menos", () => {
    expect(alPulso(1.1, pulsos)).toBe(1);
    expect(alPulso(1.25, pulsos)).toBe(1.25);
  });

  it("sin la opción, el HTML no cambia aunque lleguen pulsos", () => {
    expect(html()).toBe(html(proyectoDePrueba(), []));
  });

  it("con la opción: contenedor del plano y golpes en el pulso; en «marcada», el texto entra en él", () => {
    let p = aplicarEdicion(proyectoDePrueba(), { tipo: "agregarTexto", texto: { texto: "Hola", inicio: 3.1, duracion: 2, estilo: "titulo", posicion: "arriba" } });
    p = aplicarEdicion(p, { tipo: "fijarRitmo", intensidad: "suave" });
    const suave = html(p);
    expect(suave).toContain('<div id="ritmo">');
    expect(suave).toContain("[2,4,6,8].forEach");
    expect(suave).toContain("scale: 1.03");
    expect(suave).toContain('data-start="3.100" data-duration="2.000" data-track-index="7"');
    const marcada = html(aplicarEdicion(p, { tipo: "fijarRitmo", intensidad: "marcada" }));
    expect(marcada).toContain("scale: 1.06");
    expect(marcada).toContain('data-start="3.000" data-duration="2.100" data-track-index="7"');
    expect(aplicarEdicion(p, { tipo: "fijarRitmo", intensidad: null }).ritmo).toBeUndefined();
  });
});
