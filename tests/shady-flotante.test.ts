import { describe, expect, it } from "vitest";
import { contextoPagina, opcionesShady } from "@/components/shady-flotante";

const base = { repos: ["geeper"], nube: false, local: false, claude: false, codex: false, modelos: [] as { id: string; nombre: string }[] };

describe("la pestaña ShadyAI del asistente", () => {
  it("separa los modelos que hacen cambios de los que sólo responden", () => {
    const o = opcionesShady({
      ...base, nube: true, local: true, claude: true, codex: true,
      modelos: [{ id: "chatgpt:gpt-5", nombre: "GPT-5 (internet, tu suscripción de ChatGPT)" }, { id: "basalt:qwen4", nombre: "Qwen4 local" }],
    });
    expect(o.hacer.map((x) => x.valor)).toEqual(["hacer:auto", "hacer:fable", "hacer:opus", "hacer:sonnet", "hacer:haiku", "hacer:claude-fable-5-1", "hacer:claude-haiku-4-5", "hacer:chatgpt:gpt-5"]);
    expect(o.hacer.at(-1)?.nombre).toBe("Codex: GPT-5");
    expect(o.hablar.map((x) => x.valor)).toEqual(expect.arrayContaining(["hablar:auto", "hablar:nemotron-ultra", "hablar:local", "hablar:basalt:qwen4", "hablar:chatgpt:gpt-5"]));
  });

  it("sin Claude Code ni Codex no ofrece hacer cambios, y sin nube ni IA local tampoco «Automático»", () => {
    const o = opcionesShady({ ...base, modelos: [{ id: "lms:gemma", nombre: "Gemma" }] });
    expect(o.hacer).toEqual([]);
    expect(o.hablar.map((x) => x.valor)).toEqual(["hablar:lms:gemma"]);
  });

  it("Codex sólo aparece si hay suscripción, aunque estén los modelos de ChatGPT", () => {
    const o = opcionesShady({ ...base, claude: true, modelos: [{ id: "chatgpt:gpt-5", nombre: "GPT-5" }] });
    expect(o.hacer.some((x) => x.valor.includes("chatgpt"))).toBe(false);
  });

  it("no repite a Nemotron cuando también viene en la lista de modelos", () => {
    const o = opcionesShady({ ...base, nube: true, modelos: [{ id: "nemotron-ultra", nombre: "Nemotron Ultra (internet, gratis)" }, { id: "nemotron-lightning", nombre: "Nemotron Lightning" }] });
    const valores = o.hablar.map((x) => x.valor);
    expect(new Set(valores).size).toBe(valores.length);
    expect(valores.filter((v) => v === "hablar:nemotron-ultra")).toHaveLength(1);
  });

  it("le dice en qué página y con qué proyecto estás", () => {
    expect(contextoPagina("Apps", "/media")).toBe("(Contexto: lo pido desde Geeper, en la página «Apps», ruta /media.)");
    expect(contextoPagina("Editor del proyecto", "/proyectos/abc123/editar")).toContain("con el proyecto abc123 abierto");
  });
});
