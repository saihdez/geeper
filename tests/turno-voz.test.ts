import { describe, expect, it } from "vitest";
import { crearInterrupcion, crearTurno, fraseIncompleta } from "@/lib/turno-voz";

/** Pasa tramos [volumen, ms] cada 50 ms; el habla sube y baja como las sílabas. Devuelve cuándo terminó el turno. */
function turno(tramos: [nivel: number, ms: number, habla?: boolean][], silencioMs = 1300) {
  const t = crearTurno({ silencioMs });
  let ahora = 0;
  let hablo = false;
  for (const [nivel, ms, habla] of tramos) {
    for (const fin = ahora + ms; ahora < fin; ahora += 50) {
      const r = t.medir(habla && ahora % 400 === 0 ? nivel / 10 : nivel, ahora);
      hablo = r.hablo;
      if (r.termino) return { hablo, termino: ahora };
    }
  }
  return { hablo, termino: null };
}

describe("turno de voz", () => {
  it("cierra tras hablar y callar, no antes de hablar", () => {
    expect(turno([[0.004, 5000]])).toEqual({ hablo: false, termino: null });
    const r = turno([[0.004, 1000], [0.1, 1500, true], [0.004, 3000]]);
    expect(r.termino).toBeGreaterThan(3700);
    expect(r.termino).toBeLessThan(4000);
  });

  it("con un ventilador de fondo también se da cuenta de que callaste", () => {
    expect(turno([[0.03, 1000], [0.15, 1500, true], [0.03, 3000]]).termino).toBeLessThan(4000);
    expect(turno([[0.03, 6000]]).hablo).toBe(false);
  });

  it("oye a quien habla bajito", () => {
    expect(turno([[0.002, 500], [0.015, 1500, true], [0.002, 2000]]).termino).not.toBeNull();
  });

  it("un golpe corto no es hablar", () => {
    expect(turno([[0.004, 500], [0.4, 100], [0.004, 3000], [0.4, 100], [0.004, 3000]]).hablo).toBe(false);
  });

  it("una pausa para respirar no cierra el turno", () => {
    expect(turno([[0.1, 1000, true], [0.004, 900], [0.1, 1000, true]]).termino).toBeNull();
  });
});

describe("interrumpir", () => {
  const oir = (tramos: [number, number][]) => {
    const i = crearInterrupcion();
    let t = 0;
    for (const [nivel, ms] of tramos) for (const fin = t + ms; t < fin; t += 50) if (i.medir(nivel, t)) return true;
    return false;
  };
  it("su propia voz por los parlantes no la calla; hablarle encima, sí", () => {
    expect(oir([[0.06, 6000]])).toBe(false);
    expect(oir([[0.06, 2000], [0.15, 600]])).toBe(true);
    expect(oir([[0.003, 2000], [0.08, 600]])).toBe(true);
    expect(oir([[0.003, 2000], [0.3, 100], [0.003, 1000]])).toBe(false);
  });
});

it("reconoce una frase a medias", () => {
  for (const si of ["Quiero que el título sea...", "Quiero que el título sea", "ponlo en azul y", "Haz un video para.", "primero, eh", "make it blue and", "tres cosas:"]) expect(fraseIncompleta(si), si).toBe(true);
  for (const no of ["Ponlo en azul.", "¿Qué es eso que?", "hazlo más grande", "sí", ""]) expect(fraseIncompleta(no), no).toBe(false);
});
