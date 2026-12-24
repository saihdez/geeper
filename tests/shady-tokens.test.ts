import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { recuperarTokensClaude, recuperarTokensCodex } from "../scripts/shady/tokens";
import { sumarTokens, tokensDeResultado, tokensDeUso } from "@/servicios/shady/tokens";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BarraShady, elementosHistorial } from "@/components/shady-historial";

const hilo = "01900000-0000-7000-8000-000000000000";
const uso = { input_tokens: 120, cached_input_tokens: 100, output_tokens: 15, reasoning_output_tokens: 7 };
const esperado = { entrada: 120, cache: 100, salida: 15 };
let casa: string;
beforeEach(() => { casa = mkdtempSync(path.join(os.tmpdir(), "shady-tokens-")); });
afterEach(() => rmSync(casa, { recursive: true, force: true }));

it("cuenta caché y razonamiento una sola vez y suma las vueltas", () => {
  const codex = tokensDeResultado(JSON.stringify({ type: "turn.completed", usage: uso }), false);
  expect(codex).toEqual(esperado);
  const claude = tokensDeResultado(JSON.stringify({ type: "result", usage: { input_tokens: 10, cache_creation_input_tokens: 4, cache_read_input_tokens: 3, output_tokens: 6 } }), true);
  expect(sumarTokens(codex, claude!)).toEqual({ entrada: 137, cache: 103, salida: 21 });
  expect(tokensDeResultado(JSON.stringify({ type: "assistant", usage: uso }), true)).toBeUndefined();
  expect(tokensDeUso({ ...uso, input_tokens: -5 })).toBeUndefined();
  expect(tokensDeUso(undefined)).toBeUndefined();
});

it("recupera sólo el último acumulado del hilo y la copia correctos, incluso si se interrumpió", async () => {
  const fecha = new Date(0x019000000000).toISOString().slice(0, 10);
  const dir = path.join(casa, "sessions", ...fecha.split("-"));
  mkdirSync(dir, { recursive: true });
  const muestra = (n: number) => ({ type: "event_msg", payload: { type: "token_count", info: { total_token_usage: { ...uso, input_tokens: n } } } });
  const lineas = [{ type: "session_meta", payload: { id: hilo, cwd: "/repo" } }, muestra(105), muestra(120), muestra(120)];
  writeFileSync(path.join(dir, `rollout-fecha-${hilo}.jsonl`), lineas.map((l) => JSON.stringify(l)).join("\n") + '\n{"token_count":');
  expect(await recuperarTokensCodex(casa, hilo, "/repo")).toEqual(esperado);
  expect(await recuperarTokensCodex(casa, hilo, "/otro")).toBeUndefined();
  expect(await recuperarTokensCodex(casa, "../otro", "/repo")).toBeUndefined();
});

it("recupera Claude sin repetir bloques de la misma respuesta", async () => {
  expect(await recuperarTokensClaude(casa, hilo, "/repo")).toBeUndefined();
  const dir = path.join(casa, "projects", "-repo");
  mkdirSync(dir, { recursive: true });
  const linea = (id: string) => JSON.stringify({ type: "assistant", sessionId: hilo, cwd: "/repo", message: { id, usage: uso } });
  writeFileSync(path.join(dir, `${hilo}.jsonl`), [linea("a"), linea("a"), linea("b")].join("\n"));
  expect(await recuperarTokensClaude(casa, hilo, "/repo")).toEqual({ entrada: 240, cache: 0, salida: 30 });
});

it("conserva el consumo de una tarea con error al agrupar el historial", () => {
  const [tarea] = elementosHistorial([], [{ id: "a", pedido: "Archify", repo: "repo", estado: "error", tokens: esperado }], {});
  expect(tarea?.tokens).toEqual(esperado);
});

it("separa caché y total en la barra de tareas y distingue el historial parcial", () => {
  const html = renderToStaticMarkup(createElement(BarraShady, {
    vista: { tipo: "nueva" }, repos: ["repo"], ir: () => {},
    historial: { charlas: [], publicaciones: [], marcas: {}, recargar: async () => {}, tareas: [
      { id: "a", pedido: "Archify", repo: "repo", estado: "error", tokens: { ...esperado, parcial: true } },
      { id: "b", pedido: "Otro", repo: "repo", estado: "lista", tokens: { entrada: 20, salida: 19, cache: 10 } },
    ] },
  }));
  expect(html).toContain("35 tokens sin caché (parcial)");
  expect(html).toContain("29 tokens sin caché");
  expect(html).toContain("Entrada nueva 20 · Caché leída 100 · Salida 15 · Total 135");
  expect(html).toContain("Total 39");
});
