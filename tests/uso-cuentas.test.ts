import { describe, expect, it } from "vitest";
import { limitesDeClaude, limitesDeCodex } from "@/lib/uso-cuentas";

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
