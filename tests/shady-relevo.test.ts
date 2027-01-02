import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { charlar } from "../scripts/shady/charla";
import { rmSync } from "node:fs";
import { esSinUso, leerLista, TERMINAL } from "@/servicios/cuentas-lista";
import { PedidoAccionPr, PedidoPr } from "@/servicios/shady/prs";
import { otraCuentaConSesion, relevo } from "../scripts/shady/relevo";

const { preguntarClaude, preguntarChatgpt } = vi.hoisted(() => ({ preguntarClaude: vi.fn(), preguntarChatgpt: vi.fn() }));
const temporal = vi.hoisted(async () => ({
  DATOS: (await import("node:fs")).mkdtempSync((await import("node:os")).tmpdir() + "/shady-relevo-"),
}));
vi.mock("../scripts/shady/datos", () => temporal);
afterAll(async () => rmSync((await temporal).DATOS, { recursive: true, force: true }));
vi.mock("../scripts/shady/lista-repos", () => ({ repos: () => ({}) }));
vi.mock("@/servicios/cuentas-lista", { spy: true });
vi.mock("@/servicios/cuentas-elegir", () => ({ cuentaConMargen: async () => "terminal" }));
vi.mock("@/servicios/claude-texto", () => ({ preguntarClaude, sesionClaude: async (id: string) => id !== "caducada" }));
vi.mock("@/servicios/chatgpt-texto", () => ({ preguntarChatgpt, sesionChatgpt: async () => true }));
vi.mock("@/servicios/modelos-ia", () => ({
  rutaDe: (id: string) => ({ [id.split(":")[0]!]: id.split(":")[1] }),
  modelosChatgpt: async () => [{ id: "chatgpt:gpt-6.3-astra" }],
  modelosClaude: async () => [{ id: "claude:opus" }],
}));

const cuentas = (ids: string[] = []) => ({
  usar: TERMINAL, saltar: true, sinTerminal: false, cuentas: ids.map(id => ({ id, nombre: id })),
});
beforeEach(() => {
  vi.mocked(leerLista).mockReturnValue({ claude: cuentas(["caducada", "segunda"]), chatgpt: cuentas() });
});

it("agota primero las cuentas con sesión y no vuelve al proveedor agotado", async () => {
  const vistas = new Set<string>();
  expect(await otraCuentaConSesion(vistas, "claude", TERMINAL, true)).toEqual({ cuenta: "segunda" });
  expect(await otraCuentaConSesion(vistas, "claude", "segunda", true)).toMatchObject({ modelo: "chatgpt:gpt-6.3-astra", cuenta: TERMINAL });
  expect(await otraCuentaConSesion(vistas, "chatgpt", TERMINAL, true)).toBeNull();
});

it("permite el camino inverso y distingue las cuentas de terminal", async () => {
  const vistas = new Set<string>();
  expect(await otraCuentaConSesion(vistas, "chatgpt", TERMINAL, true)).toMatchObject({ modelo: "opus" });
  expect(await otraCuentaConSesion(vistas, "claude", TERMINAL, true)).toEqual({ cuenta: "segunda" });
  expect(await otraCuentaConSesion(vistas, "claude", "segunda", true)).toBeNull();
});

it("respeta el modo manual, los modelos apagados, las sesiones vencidas y los modelos locales", async () => {
  expect(await relevo("chatgpt:auto", ["claude:opus"])).toBeNull();
  expect(await relevo("lms:local")).toBeNull();
  expect(await otraCuentaConSesion(new Set(), "chatgpt", TERMINAL, false)).toBeNull();
  leerLista().claude.saltar = false;
  expect(await otraCuentaConSesion(new Set(), "claude", TERMINAL, true)).toBeNull();
});

it.each(["opus", "astra"])("permite iniciar y continuar el PR con %s", con => {
  expect(PedidoPr.parse({ producto: "booka", numero: 311, con }).con).toBe(con);
  expect(PedidoAccionPr.parse({ con }).con).toBe(con);
});

it("distingue la cuota del tamaño del mensaje", () => {
  expect(esSinUso("Límite de uso alcanzado")).toBe(true);
  expect(esSinUso("usage_limit_reached")).toBe(true);
  expect(esSinUso("context limit reached")).toBe(false);
  expect(esSinUso("token limit reached")).toBe(false);
});

it("reenvía la conversación una sola vez y muestra el modelo que respondió", async () => {
  preguntarClaude.mockRejectedValueOnce(new Error("usage limit reached"));
  preguntarChatgpt.mockResolvedValueOnce("continuamos");
  const r = await charlar({ modo: "charlar", motor: "claude:opus", mensajes: [{ rol: "persona", texto: "mi pregunta" }] });
  expect(r).toMatchObject({ motor: "chatgpt:gpt-6.3-astra", texto: "continuamos" });
  expect(preguntarChatgpt.mock.calls[0]?.[0]).toBe(preguntarClaude.mock.calls[0]?.[0]);
});

it("no envía la conversación a otro proveedor por un error de contexto", async () => {
  vi.clearAllMocks();
  preguntarChatgpt.mockRejectedValueOnce(new Error("context limit reached"));
  await expect(charlar({ modo: "charlar", motor: "chatgpt:auto", mensajes: [{ rol: "persona", texto: "mi pregunta" }] })).rejects.toThrow("context limit");
  expect(preguntarClaude).not.toHaveBeenCalled();
});
