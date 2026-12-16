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
