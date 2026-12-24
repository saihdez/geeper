import { describe, expect, it, vi } from "vitest";
import { admiteRapido, guardarRapido, nivelesDe, rapidoActivo } from "@/components/shady-contexto";
import { nombreCorto } from "@/components/shady-menus";
import { textoParaLeer } from "@/components/shady-voz";

describe("el menú del modelo de ShadyAI", () => {
  it("muestra nombres cortos en la pastilla", () => {
    expect(nombreCorto("Claude Code con Opus")).toBe("Opus");
    expect(nombreCorto("Nemotron Ultra (el más capaz, gratis)")).toBe("Nemotron Ultra");
    expect(nombreCorto("Automático: Nemotron Ultra")).toBe("Nemotron Ultra");
  });

  it("ofrece el modo rápido sólo donde existe", () => {
    expect(admiteRapido("chatgpt:gpt-6.3-astra", false)).toBe(true);
    expect(admiteRapido("claude:opus", false)).toBe(true);
    expect(admiteRapido("fable", true)).toBe(true);
    expect(admiteRapido("auto", true)).toBe(true);
    expect(admiteRapido("auto", false)).toBe(false);
    expect(admiteRapido("sonnet", true)).toBe(false);
    expect(admiteRapido("nemotron-ultra", false)).toBe(false);
  });

  it("cada modelo con sus niveles de esfuerzo", () => {
    expect(nivelesDe("opus")).toContain("max");
    expect(nivelesDe("sonnet")).not.toContain("max");
    expect(nivelesDe("chatgpt:x")).toContain("xhigh");
    expect(nivelesDe("haiku")).toEqual([]);
  });
});

describe("conversar por voz", () => {
  it("lee sólo la respuesta, sin razonamiento, marcas ni enlaces", () => {
    expect(textoParaLeer("<think>pienso</think>**Hola**, mira https://x.com ya")).toBe("Hola , mira ya");
  });
});

describe("el modo rápido no se queda prendido (gasta más del plan)", () => {
  it("empieza apagado aunque una versión anterior lo haya recordado, y no se guarda", () => {
    const guardado = new Map([["geeper:shady:rapido:auto", "1"]]);
    vi.stubGlobal("localStorage", { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => guardado.set(k, v), removeItem: (k: string) => guardado.delete(k) });
    vi.stubGlobal("window", new EventTarget());
    try {
      expect(rapidoActivo("auto")).toBe(false);
      guardarRapido("claude:opus", true);
      expect(rapidoActivo("opus")).toBe(true);
      expect([...guardado.keys()]).toEqual(["geeper:shady:rapido:auto"]);
      guardarRapido("opus", false);
      expect(rapidoActivo("claude:opus")).toBe(false);
    } finally { vi.unstubAllGlobals(); }
  });
});
