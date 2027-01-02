import { describe, expect, it } from "vitest";
import { duenoDe, porCapacidad, porDueno, presentar, sinRedundancias } from "@/servicios/shady/duenos";

const m = (id: string, nombre = id) => ({ id, nombre });
const ids = (l: { id: string }[]) => l.map((x) => x.id);

describe("modelos por dueño, del más capaz al menos", () => {
  it("en Coding agrupa el automático de Claude y separa las familias locales", () => {
    const deep = "gguf:DeepSeek-V4.1-Flash-1214-abliterated.gguf";
    const grupos = porDueno([
      ["Claude Code", [m("auto"), m("opus")]],
      ["PC", [m("lms:qwen4-abliterated"), m(deep), m("magnitude:deepseek-v4.1"), m("lms:openai/gpt-oss-20b")]],
    ], d => d, true);
    expect(grupos.map(([g, opciones]) => [g, ids(opciones)])).toEqual([
      ["claude", ["auto", "opus"]], ["chatgpt", ["lms:openai/gpt-oss-20b"]],
      ["deepseek", ["magnitude:deepseek-v4.1", deep]], ["qwen", ["lms:qwen4-abliterated"]],
    ]);
  });

  it("reconoce al dueño por el id o el nombre", () => {
    expect(duenoDe(m("claude:opus"))).toBe("claude");
    expect(duenoDe(m("fable"))).toBe("claude");
    expect(duenoDe(m("claude-haiku-4-5"))).toBe("claude");
    expect(duenoDe(m("lms:openai/gpt-oss-20b"))).toBe("chatgpt");
    expect(duenoDe(m("nemotron-ultra"))).toBe("nemotron");
    expect(duenoDe(m("magnitude:auto", "Magnitude"))).toBe("qwen");
    expect(duenoDe(m("lms:gemma-4-e4b-it"))).toBe("gemma");
    expect(duenoDe(m("ollama:llama"))).toBe("otros");
  });

  it("Claude como su menú: Fable, Opus, Sonnet, Haiku y las versiones anteriores al final", () => {
    expect(ids(porCapacidad([m("claude:haiku"), m("claude:claude-haiku-4-5"), m("claude:sonnet"), m("claude:claude-fable-5-1"), m("claude:opus"), m("claude:fable")])))
      .toEqual(["claude:fable", "claude:opus", "claude:sonnet", "claude:haiku", "claude:claude-fable-5-1", "claude:claude-haiku-4-5"]);
  });

  it("ChatGPT: lo más nuevo de cada familia primero (Astra, Sol, Terra, Luna) y después lo anterior", () => {
    const lista = ["chatgpt:gpt-6.3-astra", "chatgpt:gpt-6.2-astra", "chatgpt:gpt-6.2-sol", "chatgpt:gpt-6.1-terra", "chatgpt:gpt-6.1-sol", "chatgpt:gpt-6-luna", "chatgpt:gpt-5.6-luna", "chatgpt:auto"].map((id) => m(id));
    expect(ids(porCapacidad(lista))).toEqual([
      "chatgpt:auto", "chatgpt:gpt-6.3-astra", "chatgpt:gpt-6.2-sol", "chatgpt:gpt-6.1-terra", "chatgpt:gpt-6-luna",
      "chatgpt:gpt-6.2-astra", "chatgpt:gpt-6.1-sol", "chatgpt:gpt-5.6-luna",
    ]);
  });

  it("los sin censura van al final de su dueño", () => {
    expect(ids(porCapacidad([m("lms:gemma-4-31b-it-qat-uncensored-heretic", "Gemma 4 31B · sin censura"), m("lms:gemma-4-e4b-it"), m("gguf:gemma4-26b.gguf")])))
      .toEqual(["gguf:gemma4-26b.gguf", "lms:gemma-4-e4b-it", "lms:gemma-4-31b-it-qat-uncensored-heretic"]);
  });

  it("deja el automático primero y junta el resto por dueño", () => {
    const grupos = porDueno([
      ["Automático", [m("auto")]],
      ["Rápidos", [m("nemotron-lightning"), m("claude:haiku"), m("lms:gemma-4-e4b-it")]],
      ["Capaces", [m("nemotron-ultra"), m("claude:opus"), m("basalt:qwen4")]],
    ], (d) => d);
    expect(grupos.map(([g, o]) => [g, ids(o)])).toEqual([
      ["Automático", ["auto"]],
      ["claude", ["claude:opus", "claude:haiku"]],
      ["nemotron", ["nemotron-ultra", "nemotron-lightning"]],
      ["qwen", ["basalt:qwen4"]],
      ["gemma", ["lms:gemma-4-e4b-it"]],
    ]);
  });

  it("muestra la versión y para qué sirve cada uno", () => {
    expect(presentar(m("claude:fable", "Claude Fable (internet, tu suscripción)"), "es")).toMatchObject({ nombre: "Fable 5.2", detalle: "Para los retos más difíciles · Tu suscripción" });
    expect(presentar(m("auto", "Claude Code (automático)"), "es")).toMatchObject({ nombre: "Claude Code (recomendado)", detalle: "Opus 5.6 · para trabajo complejo y el día a día" });
    // La versión que manda el servicio gana: al salir otra no hay que tocar el código.
    expect(presentar(m("claude:opus", "Claude Opus 6.1 (internet, tu suscripción)"), "es").nombre).toBe("Opus 6.1");
    expect(presentar(m("auto", "Claude Opus 6.1 (internet, tu suscripción)"), "es")).toMatchObject({ detalle: expect.stringMatching(/^Opus 6\.1 · /) as string });
    const gpt = [m("chatgpt:gpt-6.3-astra", "GPT 6.3 Astra (internet, tu suscripción de ChatGPT)"), m("chatgpt:gpt-6.2-astra", "GPT 6.2 Astra (internet, tu suscripción de ChatGPT)")];
    expect(presentar(gpt[0]!, "es", undefined, gpt)).toMatchObject({ nombre: "GPT 6.3 Astra", detalle: "El más capaz, para trabajo complejo · Tu suscripción" });
    expect((presentar(gpt[1]!, "es", undefined, gpt) as { detalle?: string }).detalle).toContain("versión anterior");
    expect(presentar(m("nemotron-ultra", "Nemotron Ultra (internet, gratis)"), "es", "Más capaces: guiones y textos largos"))
      .toMatchObject({ nombre: "Nemotron Ultra", detalle: "Para guiones y textos largos · Gratis, por internet" });
    expect(presentar(m("magnitude:auto", "Magnitude: el más grande que tengas (en esta PC; tarda más, piensa mejor)"), "es", "Más capaces: guiones y textos largos"))
      .toMatchObject({ nombre: "Magnitude", detalle: "El más grande que tengas, tarda más, piensa mejor · Para guiones y textos largos · En esta PC, nada sale" });
    expect(presentar(m("lms:qwen4-35b-a3b-abliterated-ud", "Qwen4 35B · sin censura (en esta PC, LM Studio)"), "es", "Sin censura: sólo si otro se niega"))
      .toMatchObject({ nombre: "Qwen4 35B · sin censura", detalle: "Sólo si otro se niega · En esta PC, nada sale" });
  });
});

describe("DeepSeek con su dueño", () => {
  it("Magnitude va con el dueño del modelo que corre", () => {
    expect(duenoDe({ id: "magnitude:auto", nombre: "Magnitude: DeepSeek V4.1 Flash 1214 (en esta PC)" })).toBe("deepseek");
    expect(duenoDe({ id: "magnitude:auto", nombre: "Magnitude: Qwen3.8 Flash Next (en esta PC)" })).toBe("qwen");
  });
});

describe("sin los que otro supera en todo", () => {
  const locales = ["lms:qwen3.8-27b@iq3_s", "lms:qwen3.8-27b@q4_k_xl", "lms:qwen4-35b-a3b", "lms:gemma-4-e4b-it", "lms:openai/gpt-oss-20b",
    "lms:qwen4-35b-a3b-abliterated-ud", "lms:huihui-qwen3.8-27b-abliterated", "lms:gemma-4-26b-a4b-it-uncensored-heretic", "lms:gemma-4-31b-it-qat-uncensored-heretic"].map((id) => ({ id }));
  const ids = (l: { id: string }[]) => l.map((m) => m.id);

  it("Qwen4 35B deja fuera a los Qwen3.8 y Gemma 26B, también sin censura", () => {
    expect(ids(sinRedundancias(locales))).toEqual(["lms:qwen4-35b-a3b", "lms:gemma-4-e4b-it", "lms:openai/gpt-oss-20b", "lms:qwen4-35b-a3b-abliterated-ud"]);
    expect(ids(sinRedundancias([...locales, { id: "basalt:qwen4" }]))).not.toContain("lms:qwen4-35b-a3b");
    expect(ids(sinRedundancias([{ id: "basalt:qwen4" }, { id: "gguf:Qwen4-35B-A3B-Fable-5-Coding.gguf" }, { id: "gguf:Qwen4-35B-A3B-UD-Q4_K_XL-00001-of-00002.gguf" }])))
      .toEqual(["basalt:qwen4", "gguf:Qwen4-35B-A3B-Fable-5-Coding.gguf"]);
  });

  it("sin Qwen4, del Qwen3.8 queda sólo el rápido", () => {
    expect(ids(sinRedundancias([{ id: "lms:qwen3.8-27b@iq3_s" }, { id: "lms:qwen3.8-27b@q4_k_xl" }]))).toEqual(["lms:qwen3.8-27b@iq3_s"]);
  });

  it("las versiones anteriores de Claude y ChatGPT, cuando está la nueva", () => {
    const nube = ["claude:fable", "claude:claude-fable-5-1", "claude:haiku", "claude:claude-haiku-4-5", "chatgpt:auto", "chatgpt:gpt-6.3-astra", "chatgpt:gpt-6.2-astra", "chatgpt:gpt-6.2-sol", "chatgpt:gpt-6-sol", "chatgpt:gpt-6-luna"].map((id) => ({ id }));
    expect(ids(sinRedundancias(nube))).toEqual(["claude:fable", "claude:haiku", "chatgpt:gpt-6.3-astra", "chatgpt:gpt-6.2-sol", "chatgpt:gpt-6-luna"]);
    expect(ids(sinRedundancias([{ id: "fable" }, { id: "claude-fable-5-1" }]))).toEqual(["fable"]);
  });

  it("si es el único, o el que está elegido, se queda", () => {
    expect(ids(sinRedundancias([{ id: "lms:huihui-qwen3.8-27b-abliterated" }]))).toEqual(["lms:huihui-qwen3.8-27b-abliterated"]);
    expect(ids(sinRedundancias(locales, "lms:gemma-4-31b-it-qat-uncensored-heretic"))).toContain("lms:gemma-4-31b-it-qat-uncensored-heretic");
  });
});
