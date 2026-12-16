import { describe, expect, it } from "vitest";
import { filtrarModelos, normalizar } from "@/components/shady-menus";

const grupos: [string, { id: string; nombre: string }[]][] = [
  ["Rápidos", [{ id: "nemotron-lightning", nombre: "Nemotron Lightning (internet, gratis)" }, { id: "qwen38", nombre: "Qwen3.8 27B · rápido (en esta PC)" }]],
  ["Más capaces", [{ id: "opus", nombre: "Claude Code con Opus" }, { id: "qwen4", nombre: "Qwen4 35B (en esta PC, rápido y capaz)" }]],
];

describe("buscar un modelo", () => {
  it("sin texto deja todos", () => expect(filtrarModelos(grupos, "  ")).toBe(grupos));
  it("busca sin mayúsculas ni acentos y quita los grupos vacíos", () => {
    expect(filtrarModelos(grupos, "OPUS")).toEqual([["Más capaces", [grupos[1]![1][0]]]]);
    expect(filtrarModelos(grupos, "qwen rapido").flatMap(([, o]) => o.map((m) => m.id))).toEqual(["qwen38", "qwen4"]);
  });
  it("también por el nombre del grupo", () => expect(filtrarModelos(grupos, "capaces opus")).toHaveLength(1));
  it("sin coincidencias, nada", () => expect(filtrarModelos(grupos, "gpt-9")).toEqual([]));
  it("normaliza", () => expect(normalizar("Más Rápido")).toBe("mas rapido"));
});

import { gruposVisibles, idPropio } from "@/components/shady-menus";

describe("elegir modelos", () => {
  const g: [string, { id: string; nombre: string }[]][] = [
    ["Rápidos", [{ id: "nube:rapido", nombre: "Nemotron Lightning" }, { id: "claude:haiku", nombre: "Claude Haiku" }]],
    ["Más capaces", [{ id: "claude:opus", nombre: "Claude Opus" }]],
  ];
  it("arma el id de un modelo agregado y rechaza lo que no vale", () => {
    expect(idPropio("claude", " Fable ")).toBe("claude:fable");
    expect(idPropio("claude", "claude-sonnet-5-5")).toBe("claude:claude-sonnet-5-5");
    expect(idPropio("claude", "gpt-5")).toBeNull();
    expect(idPropio("chatgpt", "gpt-5.5")).toBe("chatgpt:gpt-5.5");
    expect(idPropio("chatgpt", "auto")).toBeNull();
    expect(idPropio("chatgpt", "a b")).toBeNull();
  });
  it("oculta los apagados salvo el elegido y quita grupos vacíos", () => {
    const v = gruposVisibles(g, { ocultos: ["claude:opus", "claude:haiku"], extra: [] }, "claude:haiku", "Agregados");
    expect(v).toEqual([["Rápidos", g[0]![1]]]);
  });
  it("suma los agregados sólo si su cuenta está conectada", () => {
    const extra = [{ id: "claude:fable", nombre: "fable" }, { id: "chatgpt:gpt-5.5", nombre: "gpt-5.5" }];
    const v = gruposVisibles(g, { ocultos: [], extra }, "auto", "Agregados");
    expect(v.at(-1)).toEqual(["Agregados", [extra[0]]]);
  });
});
