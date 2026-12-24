import { describe, expect, it } from "vitest";
import { limpiarMejora, pedidoMejora } from "@/servicios/shady/mejorar";

describe("mejorar la instrucción", () => {
  it("lleva el borrador y, al cambiar un repo, su nombre", () => {
    const p = pedidoMejora("  que el buscador encuentre por categoría ", "cambiar", "geeper");
    expect(p).toContain("<<<\nque el buscador encuentre por categoría\n>>>");
    expect(p).toContain("«geeper»");
    expect(pedidoMejora("hola", "charlar")).not.toContain("repositorio");
  });

  it("limpia títulos, comillas, bloques de código y el razonamiento", () => {
    expect(limpiarMejora("**Prompt mejorado:**\nEscribe 3 ideas")).toBe("Escribe 3 ideas");
    expect(limpiarMejora("```\nHaz esto\n```")).toBe("Haz esto");
    expect(limpiarMejora("«Haz esto»")).toBe("Haz esto");
    expect(limpiarMejora("<think>pienso</think>\nHaz esto")).toBe("Haz esto");
  });
});

describe("modelos de la charla en grupos", async () => {
  const { modelosEnGrupos } = await import("@/servicios/shady/grupos");
  it("pone Nemotron en su grupo, con su nombre de siempre, y ordena del más eficiente al menos", () => {
    const l = modelosEnGrupos(true, [{ id: "claude:opus", nombre: "Opus" }, { id: "claude:haiku", nombre: "Haiku" }, { id: "claude:sonnet", nombre: "Sonnet" }]);
    const ids = l.map((m) => m.id);
    expect(ids).toContain("nemotron-ultra");
    expect(ids.indexOf("nemotron-lightning")).toBeLessThan(ids.indexOf("claude:haiku"));
    expect(ids.indexOf("claude:sonnet")).toBeLessThan(ids.indexOf("claude:opus"));
    expect(l.every((m) => m.grupo)).toBe(true);
  });
  it("sin clave de NVIDIA no ofrece Nemotron", () => {
    expect(modelosEnGrupos(false, [{ id: "claude:opus", nombre: "Opus" }]).map((m) => m.id)).toEqual(["claude:opus"]);
  });
});
