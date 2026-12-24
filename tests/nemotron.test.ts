import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { pedirJson } from "@/servicios/llm-local";
import { claveNvidia, MODELOS_NEMOTRON, motivoHttp, nemotronOpcional, pareceClaveNvidia, preguntarNemotron } from "@/servicios/nemotron";

const CLAVE = "nvapi-prueba-0123456789abcdefghij";

function conClave() {
  vi.stubEnv("GEEPER_NUBE", "");
  vi.stubEnv("GEEPER_NVIDIA_KEY", CLAVE);
}

function respuesta(content: string, status = 200) {
  return new Response(JSON.stringify({ choices: [{ message: { content }, finish_reason: "stop" }] }), { status });
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("nemotron", () => {
  it("en las pruebas la nube está apagada", () => {
    expect(process.env.GEEPER_NUBE).toBe("0");
    expect(claveNvidia()).toBeNull();
  });

  it("toma la clave de la variable", () => {
    conClave();
    expect(claveNvidia()).toEqual({ clave: CLAVE, origen: "variable" });
  });

  it("reconoce una clave de NVIDIA", () => {
    expect(pareceClaveNvidia(CLAVE)).toBe(true);
    expect(pareceClaveNvidia("sk-otra")).toBe(false);
  });

  it("Lightning va sin razonamiento y con JSON; Ultra razona", async () => {
    conClave();
    const cuerpos: Record<string, unknown>[] = [];
    const pedir = vi.fn(async (_u: unknown, init?: RequestInit) => {
      cuerpos.push(JSON.parse(String(init?.body)));
      return respuesta('{"ok":true}');
    }) as unknown as typeof fetch;
    expect(await preguntarNemotron("hola", "rapido", { json: true, pedir })).toBe('{"ok":true}');
    await preguntarNemotron("hola", "pensar", { pedir });
    expect(cuerpos[0]).toMatchObject({ model: MODELOS_NEMOTRON.rapido.id, chat_template_kwargs: { enable_thinking: false }, response_format: { type: "json_object" } });
    expect(cuerpos[1]?.model).toBe(MODELOS_NEMOTRON.pensar.id);
    expect(cuerpos[1]).not.toHaveProperty("chat_template_kwargs");
  });

  it("explica los errores de NVIDIA en palabras simples", async () => {
    conClave();
    expect(motivoHttp(401)).toMatch(/clave/);
    expect(motivoHttp(429)).toMatch(/cuota/);
    const pedir = (async () => new Response("{}", { status: 429 })) as unknown as typeof fetch;
    await expect(preguntarNemotron("x", "rapido", { pedir })).rejects.toThrow(/cuota/);
    const log: string[] = [];
    expect(await nemotronOpcional("x", "rapido", (l) => log.push(l), { pedir })).toBeNull();
    expect(log[0]).toMatch(/sigo con la IA local/);
  });

  it("pedirJson usa Nemotron sin tomar la tarjeta", async () => {
    conClave();
    vi.stubGlobal("fetch", vi.fn(async () => respuesta('{"titulo":"Hola"}')));
    const candado = vi.fn(async () => null);
    const r = await pedirJson("gemma", "p", z.object({ titulo: z.string() }), { tarea: "t", nube: "rapido", candado });
    expect(r.datos).toEqual({ titulo: "Hola" });
    expect(r.modelo).toBe("Nemotron Lightning");
    expect(candado).not.toHaveBeenCalled();
  });

  it("si Nemotron falla, pedirJson sigue con la IA local", async () => {
    conClave();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
    const avisos: string[] = [];
    const candado = vi.fn(async () => null);
    await expect(pedirJson("gemma", "p", z.object({}), { tarea: "t", nube: "pensar", candado, avisar: (a) => avisos.push(a) })).rejects.toThrow();
    expect(candado).toHaveBeenCalled();
    expect(avisos[0]).toMatch(/Nemotron no respondió .*sigo con la IA local/);
  });

  it("sin «nube» no se pregunta a Nemotron (invitaciones)", async () => {
    conClave();
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    await expect(pedirJson("gemma", "p", z.object({}), { tarea: "tema de invitación", candado: async () => null })).rejects.toThrow();
    expect(f).not.toHaveBeenCalled();
  });
});
