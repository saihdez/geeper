import { describe, expect, it } from "vitest";
import { esMotorLocal, recortarCharla, separarPensamiento, textoEspera } from "@/lib/shady/charla";

describe("separarPensamiento", () => {
  it("deja igual una respuesta sin razonamiento", () => {
    expect(separarPensamiento("  Hola  ")).toEqual({ pensamiento: null, respuesta: "Hola", incompleta: false });
  });

  it("separa el razonamiento entre etiquetas", () => {
    expect(separarPensamiento("<think>Veamos…</think>\n\nUsa el botón Exportar.")).toEqual({ pensamiento: "Veamos…", respuesta: "Usa el botón Exportar.", incompleta: false });
  });

  it("entiende cuando el modelo sólo cierra la etiqueta", () => {
    expect(separarPensamiento("Pienso en esto</think>Listo.")).toEqual({ pensamiento: "Pienso en esto", respuesta: "Listo.", incompleta: false });
  });

  it("marca incompleta una respuesta que se cortó pensando", () => {
    expect(separarPensamiento("<think>Primero reviso")).toEqual({ pensamiento: "Primero reviso", respuesta: "", incompleta: true });
  });

  it("un razonamiento vacío no cuenta", () => {
    expect(separarPensamiento("<think>\n</think>Sí.").pensamiento).toBeNull();
  });
});

describe("recortarCharla", () => {
  const m = (rol: "persona" | "ia", n: number) => ({ rol, texto: "x".repeat(n) });

  it("manda todo si cabe", () => {
    const r = recortarCharla([m("persona", 10), m("ia", 10), m("persona", 10)], 100);
    expect(r.olvidados).toBe(0);
    expect(r.mensajes).toHaveLength(3);
  });

  it("olvida los primeros cuando no cabe", () => {
    const r = recortarCharla([m("persona", 60), m("ia", 30), m("persona", 30)], 70);
    expect(r.olvidados).toBe(1);
    expect(r.mensajes.map((x) => x.texto.length)).toEqual([30, 30]);
  });

  it("el último siempre va, aunque sea largo", () => {
    const r = recortarCharla([m("persona", 10), m("persona", 500)], 100);
    expect(r.mensajes).toHaveLength(1);
    expect(r.olvidados).toBe(1);
  });

  it("no le vuelve a mandar al modelo su razonamiento", () => {
    const r = recortarCharla([{ rol: "ia" as const, texto: "<think>muy largo</think>Corto." }, m("persona", 5)]);
    expect(r.mensajes[0]?.texto).toBe("Corto.");
  });

  it("como mucho 40 mensajes", () => {
    const r = recortarCharla(Array.from({ length: 50 }, () => m("persona", 1)));
    expect(r.mensajes).toHaveLength(40);
    expect(r.olvidados).toBe(10);
  });
});

describe("la espera", () => {
  it("cuenta los segundos y explica la carga del modelo local", () => {
    expect(textoEspera(3, true)).toBe("Pensando… 3 s");
    expect(textoEspera(20, true)).toMatch(/cargando la IA de esta computadora/);
    expect(textoEspera(20, false)).toBe("Pensando… 20 s");
    expect(textoEspera(50, false)).toMatch(/Sigue trabajando/);
  });

  it("sabe qué modelos corren en esta computadora", () => {
    expect(esMotorLocal("local", true)).toBe(true);
    expect(esMotorLocal("basalt:qwen4", true)).toBe(true);
    expect(esMotorLocal("auto", false)).toBe(true);
    expect(esMotorLocal("auto", true)).toBe(false);
    expect(esMotorLocal("nemotron-lightning", true)).toBe(false);
    expect(esMotorLocal("chatgpt:gpt-5", true)).toBe(false);
    expect(esMotorLocal("claude:opus", true)).toBe(false);
  });
});
