import { describe, expect, it } from "vitest";
import { estadoFinalJuego, promptInicialJuego, rangoDeVuelta } from "@/servicios/juegos";
import { promptAgente } from "@/lib/juegos-texto";

describe("rangoDeVuelta", () => {
  it("la primera vuelta ocupa casi toda la barra y cada arreglo 5 puntos", () => {
    expect(rangoDeVuelta(0)).toEqual([0.04, 0.86]);
    expect(rangoDeVuelta(1)).toEqual([0.86, 0.9]);
    expect(rangoDeVuelta(2)[0]).toBeCloseTo(0.91);
    expect(rangoDeVuelta(2)[1]).toBeCloseTo(0.95);
  });
});

describe("estadoFinalJuego", () => {
  it("listo, con problemas o fallido", () => {
    expect(estadoFinalJuego(true, true)).toBe("listo");
    expect(estadoFinalJuego(false, true)).toBe("con-problemas");
    expect(estadoFinalJuego(false, false)).toBe("fallido");
  });
});

describe("promptInicialJuego", () => {
  it("con problemas pide arreglarlos", () => {
    expect(promptInicialJuego({ descripcion: "d", estado: "listo" }, "c", ["p"])).toBe(promptAgente({ descripcion: "d", problemas: ["p"] }));
  });
  it("juego existente: sólo el cambio", () => {
    expect(promptInicialJuego({ descripcion: "d", estado: "con-problemas" }, "c", [])).toBe(promptAgente({ descripcion: "d", cambio: "c" }));
  });
  it("juego que nunca quedó: descripción y cambio juntos", () => {
    expect(promptInicialJuego({ descripcion: "d", estado: "fallido" }, "c", [])).toBe(promptAgente({ descripcion: "d\n\nc" }));
    expect(promptInicialJuego({ descripcion: "d", estado: "nuevo" }, undefined, [])).toBe(promptAgente({ descripcion: "d" }));
  });
});
