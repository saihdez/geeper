import { describe, expect, it } from "vitest";
import { usoTotal } from "@/lib/uso-total";

const l = (nombre: string, usado: number) => ({ nombre, usado, reinicia: "Dec 20, 8pm" });

describe("usoTotal", () => {
  it("detecta el bloqueo aunque cada cuenta haya agotado un límite distinto", () => {
    const r = usoTotal([
      { limites: [l("Sesión (5 h)", 100), l("Semana (todos los modelos)", 35)] },
      { limites: [l("Sesión (5 h)", 0), l("Semana (todos los modelos)", 100), l("Semana (Fable)", 38)] },
    ]);
    expect(r.bloqueadas).toBe(2);
    expect(r.limites.map((x) => x.usado)).toEqual([50, 68, 38]);
  });

  it("cuenta una sola vez cada bloqueo y distingue cuotas por modelo y datos ausentes", () => {
    const r = usoTotal([
      { limites: [l("Sesión (5 h)", 100), l("Semana", 100)] },
      { limites: [l("Semana (todos los modelos)", 99), l("Semana (Fable)", 100)] },
      { limites: [] },
    ]);
    expect(r).toMatchObject({ cuentas: 2, bloqueadas: 1 });
  });

  it("promedia cada límite entre las cuentas que lo tienen", () => {
    const r = usoTotal([
      { limites: [l("Sesión (5 h)", 100), l("Semana", 50)] },
      { limites: [l("Sesión (5 h)", 0), l("Semana", 10), l("Semana (Fable)", 38)] },
    ]);
    expect(r.cuentas).toBe(2);
    expect(r.limites).toEqual([
      { nombre: "Sesión (5 h)", usado: 50, reinicia: null },
      { nombre: "Semana", usado: 30, reinicia: null },
      { nombre: "Semana (Fable)", usado: 38, reinicia: null },
    ]);
  });

  it("no cuenta las cuentas que todavía no dieron su uso y recorta valores fuera de 0-100", () => {
    const r = usoTotal([{ limites: [] }, { limites: [l("Semana", 140)] }, { limites: [l("Semana", -5)] }]);
    expect(r.cuentas).toBe(2);
    expect(r.limites).toEqual([{ nombre: "Semana", usado: 50, reinicia: null }]);
  });
});
