import { describe, expect, it } from "vitest";
import { tieneMargen } from "@/servicios/cuentas-elegir";
import { consultaUsoCodex, limitesDeClaude, limitesDeCodex } from "@/servicios/uso-cuentas";

describe("uso de las cuentas", () => {
  it("lee el /usage de Claude Code", () => {
    const texto = [
      "You are currently using your subscription to power your Claude Code usage",
      "",
      "Current session: 2% used · resets Dec 16, 6:29am (America/Costa_Rica)",
      "Current week (all models): 72% used · resets Dec 20, 7:59pm (America/Costa_Rica)",
      "Current week (Fable): 38% used · resets Dec 20, 7:59pm (America/Costa_Rica)",
      "  84%  Start fresh when you switch tasks",
    ].join("\n");
    expect(limitesDeClaude(texto)).toEqual([
      { nombre: "Sesión (5 h)", usado: 2, reinicia: "Dec 16, 6:29am" },
      { nombre: "Semana (todos los modelos)", usado: 72, reinicia: "Dec 20, 7:59pm" },
      { nombre: "Semana (Fable)", usado: 38, reinicia: "Dec 20, 7:59pm" },
    ]);
  });

  it("lee el formato con el tiempo transcurrido en medio, y uno que no dice cuándo se reinicia", () => {
    const texto = [
      "Current session: 65% used · 2h 5m of 5h · resets Dec 24, 8:10pm (America/Guatemala)",
      "Current week (all models): 51% used · day 4 of 7 · resets Dec 27, 8pm (America/Guatemala)",
      "Current week (Fable): 0% used",
      "Last 24h · 2416 requests · 60 sessions",
    ].join("\n");
    expect(limitesDeClaude(texto)).toEqual([
      { nombre: "Sesión (5 h)", usado: 65, reinicia: "Dec 24, 8:10pm" },
      { nombre: "Semana (todos los modelos)", usado: 51, reinicia: "Dec 27, 8pm" },
      { nombre: "Semana (Fable)", usado: 0, reinicia: null },
    ]);
  });

  it("lee los límites de Codex", () => {
    const r = limitesDeCodex({
      primary: { usedPercent: 32, windowDurationMins: 300, resetsAt: 1797423487 },
      secondary: { usedPercent: 7, windowDurationMins: 10080, resetsAt: null },
      planType: "plus",
    });
    expect(r.plan).toBe("ChatGPT Plus");
    expect(r.limites.map((l) => [l.nombre, l.usado])).toEqual([["Sesión (5 h)", 32], ["Semana", 7]]);
    expect(r.limites[0]?.reinicia).toMatch(/^2026-/);
  });
});

describe("consulta de uso con Codex", () => {
  const error = { message: "401 Unauthorized token_expired" };
  const cuenta = { account: { email: "prueba@example.com" } };
  const plan = { rateLimits: { planType: "pro" } };

  it("espera la renovación y descarta la respuesta anterior", () => {
    const pedidos: object[] = [];
    const recibir = consultaUsoCodex((p) => pedidos.push(p));
    expect(recibir({ id: 2, error })).toBeUndefined();
    expect(pedidos[2]).toMatchObject({ method: "account/read", params: { refreshToken: true } });
    recibir({ id: 3, result: cuenta });
    expect(pedidos).toHaveLength(3);
    recibir({ id: 4, result: cuenta });
    expect(pedidos[3]).toMatchObject({ method: "account/rateLimits/read" });
    expect(recibir({ id: 5, result: plan })).toMatchObject({ plan: "ChatGPT Pro", correo: cuenta.account.email });
  });

  it("pide entrar si la renovación falla o se repite el 401, sin mostrar el error técnico", () => {
    for (const fallaAlRenovar of [true, false]) {
      const pedidos: object[] = [];
      const recibir = consultaUsoCodex((p) => pedidos.push(p));
      recibir({ id: 2, error });
      const r = recibir({ id: 4, ...(fallaAlRenovar ? { error } : { result: cuenta }) }) ?? recibir({ id: 5, error });
      expect(r?.requiereEntrada).toBe(true);
      expect(tieneMargen(r!)).toBe(false);
      expect(r?.error).not.toContain("401");
      expect(pedidos.length).toBe(fallaAlRenovar ? 3 : 4);
    }
  });

  it("no renueva en una consulta normal ni ante errores del servicio", () => {
    const pedidos: object[] = [];
    const recibir = consultaUsoCodex((p) => pedidos.push(p));
    recibir({ id: 3, result: cuenta });
    expect(recibir({ id: 2, result: plan })?.plan).toBe("ChatGPT Pro");
    expect(recibir({ id: 2, error: { message: "503" } })?.requiereEntrada).toBeUndefined();
    expect(pedidos).toHaveLength(2);
  });
});
