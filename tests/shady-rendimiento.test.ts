import { describe, expect, it } from "vitest";
import { calidad, esNegativa, leerRendimiento, ordenarPorRendimiento, registrar, rendimientoVacio, resumenRendimiento, votar } from "@/servicios/shady/rendimiento";

const clave = "normal:escribir";

describe("el Automático aprende de cómo rinde cada modelo", () => {
  it("sin datos respeta el orden de siempre", () => {
    const r = rendimientoVacio();
    expect(ordenarPorRendimiento(["nemotron-ultra", "claude:sonnet"], r, clave).ruta).toEqual(["nemotron-ultra", "claude:sonnet"]);
  });

  it("baja al que falla o se niega y sube al siguiente", () => {
    const r = rendimientoVacio();
    for (let i = 0; i < 6; i++) registrar(r, { motor: "nemotron-ultra", clave, resultado: i % 2 ? "fallo" : "negativa" });
    for (let i = 0; i < 4; i++) registrar(r, { motor: "claude:sonnet", clave, resultado: "ok", ms: 3000 });
    const o = ordenarPorRendimiento(["nemotron-ultra", "claude:sonnet"], r, clave);
    expect(o.ruta[0]).toBe("claude:sonnet");
    expect(o.aprendido).toBe(true);
  });

  it("los 👎 pesan y se pueden quitar", () => {
    const r = rendimientoVacio();
    for (let i = 0; i < 4; i++) registrar(r, { motor: "nemotron-ultra", clave, resultado: "ok", ms: 2000, id: `00000000-0000-4000-8000-00000000000${i}` });
    registrar(r, { motor: "claude:sonnet", clave, resultado: "ok", ms: 2000 });
    for (let i = 0; i < 4; i++) votar(r, `00000000-0000-4000-8000-00000000000${i}`, -1);
    expect(ordenarPorRendimiento(["nemotron-ultra", "claude:sonnet"], r, clave).ruta[0]).toBe("claude:sonnet");
    for (let i = 0; i < 4; i++) votar(r, `00000000-0000-4000-8000-00000000000${i}`, 0);
    expect(r.modelos["nemotron-ultra"]![clave]!.neg).toBe(0);
    expect(votar(r, "no-existe", 1)).toBe(false);
  });

  it("en lo rápido prefiere al que responde antes, si los dos responden bien", () => {
    const r = rendimientoVacio();
    const c = "simple:charla";
    for (let i = 0; i < 8; i++) {
      registrar(r, { motor: "nemotron-lightning", clave: c, resultado: "ok", ms: 20_000 });
      registrar(r, { motor: "basalt:qwen4", clave: c, resultado: "ok", ms: 800 });
    }
    expect(ordenarPorRendimiento(["nemotron-lightning", "basalt:qwen4"], r, c).ruta[0]).toBe("basalt:qwen4");
  });

  it("cada tanto prueba un gratis poco conocido, nunca uno de la suscripción", () => {
    const r = rendimientoVacio();
    const vistos = Array.from({ length: 16 }, () => ordenarPorRendimiento(["claude:opus", "claude:sonnet", "nemotron-ultra"], r, "dificil:razonar"));
    const probados = vistos.filter((o) => o.probando);
    expect(probados.length).toBe(2);
    expect(probados.every((o) => o.ruta[0] === "nemotron-ultra")).toBe(true);
  });

  it("la calidad con pocos datos se queda cerca de lo supuesto", () => {
    expect(calidad(undefined, 0.8)).toBe(0.8);
    expect(calidad({ n: 1, fallos: 1, negativas: 0, pos: 0, neg: 0, ms: [] }, 0.8)).toBeGreaterThan(0.6);
  });

  it("resume y vuelve a leer lo guardado", () => {
    const r = rendimientoVacio();
    for (let i = 0; i < 3; i++) registrar(r, { motor: "claude:haiku", clave, resultado: "ok", ms: 1500, id: `10000000-0000-4000-8000-00000000000${i}` });
    votar(r, "10000000-0000-4000-8000-000000000000", 1);
    expect(resumenRendimiento(r)["claude:haiku"]).toEqual({ n: 3, segundos: 1.5, fiable: 1, aprobacion: 1 });
    expect(leerRendimiento(JSON.stringify(r)).modelos["claude:haiku"]!["*"]!.n).toBe(3);
    expect(leerRendimiento("roto").modelos).toEqual({});
  });

  it("reconoce cuando un modelo se niega", () => {
    expect(esNegativa("Lo siento, pero no puedo ayudarte con eso.")).toBe(true);
    expect(esNegativa("I'm sorry, but I can't help with that request.")).toBe(true);
    expect(esNegativa("No puedo creer lo bien que quedó. Aquí tienes el texto: …")).toBe(false);
    expect(esNegativa("Claro, aquí tienes el correo.")).toBe(false);
  });
});
