import { describe, expect, it } from "vitest";
import { duenoDe, porDueno, porEficiencia } from "@/lib/shady/duenos";

const m = (id: string, nombre = id) => ({ id, nombre });

describe("modelos por dueño y eficiencia", () => {
  it("reconoce al dueño por el id o el nombre", () => {
    expect(duenoDe(m("claude:opus"))).toBe("claude");
    expect(duenoDe(m("fable"))).toBe("claude");
    expect(duenoDe(m("lms:openai/gpt-oss-20b"))).toBe("chatgpt");
    expect(duenoDe(m("nemotron-ultra"))).toBe("nemotron");
    expect(duenoDe(m("magnitude:auto", "Magnitude"))).toBe("qwen");
    expect(duenoDe(m("lms:gemma-4-e4b-it"))).toBe("gemma");
    expect(duenoDe(m("ollama:llama"))).toBe("otros");
  });

  it("ordena del más eficiente al menos, con los sin censura al final", () => {
    const claude = porEficiencia([m("claude:fable"), m("claude:opus"), m("claude:haiku"), m("claude:sonnet")]).map((x) => x.id);
    expect(claude).toEqual(["claude:haiku", "claude:sonnet", "claude:opus", "claude:fable"]);
    const gpt = porEficiencia([m("chatgpt:gpt-6.3-astra"), m("chatgpt:gpt-6.2-sol"), m("chatgpt:gpt-6-luna"), m("chatgpt:auto")]).map((x) => x.id);
    expect(gpt).toEqual(["chatgpt:auto", "chatgpt:gpt-6-luna", "chatgpt:gpt-6.2-sol", "chatgpt:gpt-6.3-astra"]);
    const gemma = porEficiencia([m("lms:gemma-4-31b-it-qat-uncensored-heretic", "Gemma 4 31B · sin censura"), m("gguf:gemma4-26b.gguf"), m("lms:gemma-4-e4b-it")]).map((x) => x.id);
    expect(gemma).toEqual(["lms:gemma-4-e4b-it", "gguf:gemma4-26b.gguf", "lms:gemma-4-31b-it-qat-uncensored-heretic"]);
  });

  it("deja el automático primero y junta el resto por dueño", () => {
    const grupos = porDueno([
      ["Automático", [m("auto")]],
      ["Rápidos", [m("nemotron-lightning"), m("claude:haiku"), m("lms:gemma-4-e4b-it")]],
      ["Capaces", [m("nemotron-ultra"), m("claude:opus"), m("basalt:qwen4")]],
    ], (d) => d);
    expect(grupos.map(([g, o]) => [g, o.map((x) => x.id)])).toEqual([
      ["Automático", ["auto"]],
      ["claude", ["claude:haiku", "claude:opus"]],
      ["nemotron", ["nemotron-lightning", "nemotron-ultra"]],
      ["qwen", ["basalt:qwen4"]],
      ["gemma", ["lms:gemma-4-e4b-it"]],
    ]);
  });
});
