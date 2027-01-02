/** Cuánto se usa cada modelo desde Geeper: se anota en una carpeta temporal y se suma por período. */
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { preguntarNemotron } from "@/servicios/nemotron";
import { anotarUso, rutaUso, tokensDeChat } from "@/servicios/uso-modelos";
import { nombreUso, resumenUso, sumarUso } from "@/servicios/uso-modelos-resumen";

let dir: string, tareas: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "geeper-uso-"));
  tareas = path.join(dir, "tareas");
  mkdirSync(tareas);
  vi.stubEnv("GEEPER_CONFIG", dir);
});
afterEach(() => { vi.unstubAllEnvs(); rmSync(dir, { recursive: true, force: true }); });

it("cuenta pedidos, tokens y fallos de Nemotron, sin guardar lo que se pidió", async () => {
  vi.stubEnv("GEEPER_NUBE", "1");
  vi.stubEnv("GEEPER_NVIDIA_KEY", "nvapi-prueba");
  const bien = async () => Response.json({ choices: [{ message: { content: "hola" } }], usage: { prompt_tokens: 100, completion_tokens: 20 } });
  await preguntarNemotron("un secreto", "rapido", { pedir: bien as typeof fetch });
  await expect(preguntarNemotron("un secreto", "rapido", { pedir: (async () => new Response("", { status: 429 })) as typeof fetch })).rejects.toThrow("cuota");
  expect(resumenUso(new Date(), tareas).hoy.nvidia).toEqual([{ nombre: "Nemotron Lightning", pedidos: 2, tokens: 120, fallos: 1 }]);
  expect(readFileSync(rutaUso(new Date()), "utf8")).not.toMatch(/secreto|hola|nvapi/);
});

it("suma las tareas de ShadyAI sin las lecturas de caché, y aguanta archivos rotos", () => {
  const tarea = (id: string, datos: object) => writeFileSync(path.join(tareas, `${id}.json`), JSON.stringify(datos));
  const inicio = new Date().toISOString();
  const tokens = { entrada: 1000, cache: 900, salida: 50 };
  tarea("a", { modelo: "opus", inicio, tokens });
  tarea("b", { modelo: "nemotron-ultra", inicio, tokens });
  tarea("c", { modelo: "lms:qwen4-35b-a3b-abliterated-ud", inicio, tokens });
  tarea("d", { sinConversacion: true, id: "d" });
  writeFileSync(path.join(tareas, "e.json"), "{");
  anotarUso("claude", "opus", { tokens: 10 });
  appendFileSync(rutaUso(new Date()), '{"cuando":');
  const { hoy } = resumenUso(new Date(), tareas);
  expect(hoy.claude).toEqual([{ nombre: "Claude Opus", pedidos: 2, tokens: 160, fallos: 0 }]);
  expect(hoy.nvidia).toMatchObject([{ nombre: "Nemotron Ultra", tokens: 150 }]);
  expect(hoy.pc).toMatchObject([{ nombre: "Qwen4 35B · sin censura", tokens: 150 }]);
});

it("separa por período y pone primero el más usado", () => {
  const l = (cuando: number, modelo: string, tokens: number) => ({ cuando, lugar: "nvidia" as const, modelo, tokens });
  const lineas = [l(1, "nemotron-ultra", 5), l(10, "nemotron-ultra", 5), l(10, "nvidia:org/otro", 50)];
  expect(sumarUso(lineas, 5).nvidia.map((m) => [m.nombre, m.tokens])).toEqual([["otro", 50], ["Nemotron Ultra", 5]]);
});

it("nombra igual al mismo modelo venga de donde venga", () => {
  expect(nombreUso("nvidia", "nvidia/nemotron-3-ultra-550b-a55b")).toBe(nombreUso("nvidia", "nemotron-ultra"));
  expect(nombreUso("chatgpt", "auto")).toBe(nombreUso("chatgpt", "chatgpt:auto"));
  expect(nombreUso("pc", "basalt:qwen4")).toBe("Qwen4 35B");
  expect(nombreUso("pc", "ollama:qwen3.8:27b-iq3")).toBe("qwen3.8:27b-iq3");
  expect(tokensDeChat({ usage: null })).toBeUndefined();
});
