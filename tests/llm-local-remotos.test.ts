/**
 * pedirJson: los escalones que no usan la tarjeta (Nemotron, Claude, ChatGPT) y su caída a la IA local.
 * Nada corre de verdad: los servicios están simulados y, cuando hay que caer a la IA local, el candado
 * de la tarjeta viene ocupado, así que la llamada termina en «gpu-ocupada» sin tocar Docker ni Ollama.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

const m = vi.hoisted(() => ({
  eleccion: "auto",
  nemotron: vi.fn(),
  claude: vi.fn(),
  chatgpt: vi.fn(),
}));

vi.mock("@/servicios/modelos-ia", async (orig) => ({ ...(await orig<typeof import("@/servicios/modelos-ia")>()), modeloElegido: async () => m.eleccion }));
vi.mock("@/servicios/nemotron", async (orig) => ({ ...(await orig<typeof import("@/servicios/nemotron")>()), claveNvidia: () => ({ clave: "k", origen: "env" }), preguntarNemotron: m.nemotron }));
vi.mock("@/servicios/claude-texto", async (orig) => ({ ...(await orig<typeof import("@/servicios/claude-texto")>()), preguntarClaude: m.claude }));
vi.mock("@/servicios/chatgpt-texto", async (orig) => ({ ...(await orig<typeof import("@/servicios/chatgpt-texto")>()), preguntarChatgpt: m.chatgpt }));

import { pedirJson } from "@/servicios/llm-local";

const Esquema = z.object({ ok: z.boolean() });
const ocupada = vi.fn(async () => null);

beforeEach(() => {
  m.eleccion = "auto";
  m.nemotron.mockReset();
  m.claude.mockReset();
  m.chatgpt.mockReset();
  ocupada.mockClear();
});

describe("pedirJson: escalones sin tarjeta", () => {
  it("Nemotron responde y no se toca la tarjeta", async () => {
    m.nemotron.mockResolvedValue('{"ok":true}');
    const r = await pedirJson("qwen", "hola", Esquema, { tarea: "t", nube: "rapido", candado: ocupada });
    expect(r.datos).toEqual({ ok: true });
    expect(ocupada).not.toHaveBeenCalled();
  });

  it("Nemotron con forma equivocada o caído avisa y sigue en local", async () => {
    const avisos: string[] = [];
    m.nemotron.mockResolvedValueOnce('{"otro":1}').mockRejectedValueOnce(new Error("caído"));
    for (let i = 0; i < 2; i++) {
      await expect(pedirJson("qwen", "hola", Esquema, { tarea: "t", nube: "rapido", candado: ocupada, avisar: (a) => avisos.push(a) })).rejects.toMatchObject({ causa: "gpu-ocupada" });
    }
    expect(avisos).toEqual(["La respuesta de Nemotron no tenía la forma pedida; sigo con la IA local.", "Nemotron no respondió (caído); sigo con la IA local."]);
  });

  it("Claude elegido: responde con su nombre, aun con cercas de Markdown", async () => {
    m.eleccion = "claude:sonnet";
    m.claude.mockResolvedValue('```json\n{"ok":true}\n```');
    const r = await pedirJson("qwen", "hola", Esquema, { tarea: "t", eleccion: "guion", candado: ocupada });
    expect(r.datos).toEqual({ ok: true });
    expect(r.modelo).toBe("Claude (sonnet)");
    expect(ocupada).not.toHaveBeenCalled();
  });

  it("Claude con forma equivocada o caído avisa y sigue; si la persona cancela, el error sale", async () => {
    m.eleccion = "claude:sonnet";
    const avisos: string[] = [];
    m.claude.mockResolvedValueOnce('{"x":1}').mockRejectedValueOnce(new Error("sin sesión"));
    for (let i = 0; i < 2; i++) {
      await expect(pedirJson("qwen", "hola", Esquema, { tarea: "t", eleccion: "guion", candado: ocupada, avisar: (a) => avisos.push(a) })).rejects.toMatchObject({ causa: "gpu-ocupada" });
    }
    expect(avisos).toEqual(["La respuesta de Claude no tenía la forma pedida; sigo con la IA local.", "Claude no respondió (sin sesión); sigo con la IA local."]);
    const ac = new AbortController();
    ac.abort();
    m.claude.mockRejectedValueOnce(new Error("cancelado"));
    await expect(pedirJson("qwen", "hola", Esquema, { tarea: "t", eleccion: "guion", candado: ocupada, signal: ac.signal })).rejects.toThrow("cancelado");
  });

  it("ChatGPT elegido: responde con su nombre; si falla, avisa y sigue", async () => {
    m.eleccion = "chatgpt:gpt-5";
    m.chatgpt.mockResolvedValueOnce('{"ok":true}').mockRejectedValueOnce(new Error("sin cuenta"));
    const r = await pedirJson("qwen", "hola", Esquema, { tarea: "t", eleccion: "guion", candado: ocupada });
    expect(r.modelo).toBe("ChatGPT (gpt-5)");
    const avisos: string[] = [];
    await expect(pedirJson("qwen", "hola", Esquema, { tarea: "t", eleccion: "guion", candado: ocupada, avisar: (a) => avisos.push(a) })).rejects.toMatchObject({ causa: "gpu-ocupada" });
    expect(avisos[0]).toBe("ChatGPT no respondió (sin cuenta); sigo con la IA local.");
  });

  it("con imágenes no se sale a ningún servicio", async () => {
    m.eleccion = "claude:sonnet";
    await expect(pedirJson("qwen", "hola", Esquema, { tarea: "t", eleccion: "guion", candado: ocupada, imagenes: ["x"] })).rejects.toMatchObject({ causa: "gpu-ocupada" });
    expect(m.claude).not.toHaveBeenCalled();
  });
});
