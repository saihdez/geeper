import { beforeEach, describe, expect, it, vi } from "vitest";
import { contextoEnLinea, leerEventoClaude, PedidoCambio } from "@/servicios/shady/texto";

const estado = vi.hoisted(() => ({ lista: {} as Record<string, unknown>, sesion: new Set<string>(), usado: {} as Record<string, number> }));
vi.mock("@/servicios/cuentas-lista", async (real) => ({ ...(await real<object>()), leerLista: () => estado.lista }));
vi.mock("@/servicios/claude-texto", () => ({ sesionClaude: async (id: string) => estado.sesion.has(id) }));
vi.mock("@/servicios/chatgpt-texto", () => ({ sesionChatgpt: async (id: string) => estado.sesion.has(id) }));
const uso = async (id: string) => ({ plan: null, limites: [{ nombre: "Semana", usado: estado.usado[id] ?? 0, reinicia: null }] });
vi.mock("@/servicios/uso-cuentas", () => ({ usoClaude: uso, usoChatgpt: uso }));
const { cuentaParaSeguir } = await import("@/servicios/cuentas-elegir");

describe("con qué cuenta sigue una tarea", () => {
  beforeEach(() => {
    const d = { usar: "terminal", saltar: true, sinTerminal: false, cuentas: [{ id: "ab12", nombre: "" }] };
    estado.lista = { claude: d, chatgpt: d };
    estado.sesion = new Set(["terminal", "ab12"]);
    estado.usado = {};
  });
  it("la misma mientras tenga sesión y uso", async () => {
    expect(await cuentaParaSeguir("claude", "ab12")).toBe("ab12");
  });
  it("otra si la quitaron de Geeper, perdió la sesión o se quedó sin uso", async () => {
    expect(await cuentaParaSeguir("claude", "yanoesta")).toBe("terminal");
    estado.sesion.delete("ab12");
    expect(await cuentaParaSeguir("claude", "ab12")).toBe("terminal");
    estado.sesion.add("ab12");
    estado.usado = { ab12: 100 };
    expect(await cuentaParaSeguir("claude", "ab12")).toBe("terminal");
  });
  it("la misma si ninguna tiene uso, o si la persona no quiere saltar", async () => {
    estado.usado = { ab12: 100, terminal: 100 };
    expect(await cuentaParaSeguir("claude", "ab12")).toBe("ab12");
    (estado.lista.claude as { saltar: boolean }).saltar = false;
    estado.usado = { ab12: 100 };
    expect(await cuentaParaSeguir("claude", "ab12")).toBe("ab12");
  });
});

describe("el círculo de contexto de una tarea", () => {
  it("cuenta lo de la conversación, no lo de los ayudantes, y baja al resumir", () => {
    const usage = { input_tokens: 2, cache_read_input_tokens: 100, cache_creation_input_tokens: 50, output_tokens: 8 };
    expect(contextoEnLinea(JSON.stringify({ type: "assistant", message: { usage } }))).toEqual({ usado: 160 });
    expect(contextoEnLinea(JSON.stringify({ type: "assistant", parent_tool_use_id: "x", message: { usage } }))).toEqual({});
    expect(contextoEnLinea(JSON.stringify({ type: "result", modelUsage: { a: { contextWindow: 200000 }, b: { contextWindow: 1000000 } } }))).toEqual({ tope: 1000000 });
    const corte = JSON.stringify({ type: "system", subtype: "compact_boundary", compact_metadata: { post_tokens: 30 } });
    expect(contextoEnLinea(corte)).toEqual({ usado: 30 });
    expect(leerEventoClaude(corte)).toEqual([{ tipo: "aviso", texto: "Conversación resumida aquí" }]);
    expect(contextoEnLinea("null")).toEqual({});
  });
  it("un archivo adjunto entra en el pedido", () => {
    expect(PedidoCambio.parse({ modo: "cambiar", repo: "geeper", pedido: "x".repeat(16_500), visible: "" }).visible).toBe("");
  });
});
