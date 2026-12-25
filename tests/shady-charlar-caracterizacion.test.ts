/** Fija a quién le pregunta la charla: el modelo elegido, su relevo sin cuota y el orden del automático. */
import { rmSync } from "node:fs";
import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { charlar } from "../scripts/shady/charla";
import { PedidoCharla } from "@/servicios/shady/texto";

const m = vi.hoisted(() => ({ claude: vi.fn(), chatgpt: vi.fn(), relevo: vi.fn(), ruta: [] as string[] }));
const temporal = vi.hoisted(async () => ({ DATOS: (await import("node:fs")).mkdtempSync((await import("node:os")).tmpdir() + "/shady-charlar-") }));
vi.mock("../scripts/shady/datos", () => temporal);
vi.mock("../scripts/shady/lista-repos", () => ({ repos: () => ({}) }));
vi.mock("../scripts/shady/gpu-charla", () => ({ reservarParaCharla: async () => ({ liberar: () => {} }) }));
vi.mock("../scripts/shady/relevo", () => ({ relevo: m.relevo }));
vi.mock("@/servicios/claude-texto", () => ({ preguntarClaude: m.claude }));
vi.mock("@/servicios/chatgpt-texto", () => ({ preguntarChatgpt: m.chatgpt }));
vi.mock("@/servicios/llama-local", async (original) => ({ ...(await original<object>()), llamaDisponible: () => false }));
vi.mock("@/servicios/modelos-ia", () => ({
  rutaDe: (id: string) => ({ [id.split(":")[0]!]: id.split(":")[1] }), modelosClaude: async () => [], modelosChatgpt: async () => [], modelosLocales: async () => [],
}));
vi.mock("@/servicios/shady/rendimiento", async (original) => ({ ...(await original<object>()), ordenarPorRendimiento: (ruta: string[]) => ({ ruta: [...ruta], aprendido: true, probando: false }) }));
vi.mock("@/servicios/shady/enrutador", async (original) => ({ ...(await original<object>()), rutaAutomatica: () => m.ruta, rutaSinCensura: () => m.ruta, razonDe: (_: unknown, i: number) => `opción ${i + 1}` }));

const pedido = (motor: string, x: object = {}) => PedidoCharla.parse({ modo: "charlar", motor, mensajes: [{ rol: "persona", texto: "hola" }], ...x });
const NEGATIVA = "Lo siento, no puedo ayudarte con eso.";
const SIN_CUOTA = new Error("You've hit your usage limit");
afterAll(async () => rmSync((await temporal).DATOS, { recursive: true, force: true }));
beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  m.ruta = ["claude:opus", "chatgpt:gpt"];
  m.claude.mockResolvedValue("de Claude");
  m.chatgpt.mockResolvedValue("de ChatGPT");
  m.relevo.mockResolvedValue(null);
});

it("responde con el modelo elegido y, si falla por otra cosa, lo dice", async () => {
  expect(await charlar(pedido("claude:opus"))).toEqual({ texto: "de Claude", motor: "claude:opus", rid: expect.any(String) });
  m.claude.mockRejectedValue(new Error("se cayó"));
  await expect(charlar(pedido("claude:opus"))).rejects.toThrow("se cayó");
  expect(m.relevo).not.toHaveBeenCalled();
});

it("sin cuota responde el relevo, sin el nivel del anterior; sin relevo, el fallo original", async () => {
  m.claude.mockRejectedValue(SIN_CUOTA);
  await expect(charlar(pedido("claude:opus"))).rejects.toThrow(SIN_CUOTA);
  m.relevo.mockResolvedValue({ motor: "chatgpt:gpt", nombre: "Astra" });
  expect(await charlar(pedido("claude:opus", { nivel: "high" }))).toMatchObject({ texto: "de ChatGPT", motor: "chatgpt:gpt", razon: "Se agotó la cuota. Respondió Astra." });
  expect(m.chatgpt.mock.calls[0]![2].nivel).toBeUndefined();
});

it("en automático salta al siguiente si falla o se niega, y suma el relevo sin cuota", async () => {
  expect(await charlar(pedido("auto"))).toMatchObject({ motor: "claude:opus", razon: "opción 1 · por cómo ha rendido" });
  m.claude.mockResolvedValue(NEGATIVA);
  expect(await charlar(pedido("auto"))).toMatchObject({ motor: "chatgpt:gpt", razon: "opción 2 · por cómo ha rendido · el anterior se negó" });
  m.claude.mockRejectedValue(SIN_CUOTA);
  m.ruta = ["claude:opus"];
  m.relevo.mockResolvedValue({ motor: "chatgpt:gpt", nombre: "Astra" });
  expect(await charlar(pedido("auto"))).toMatchObject({ texto: "de ChatGPT", razon: "opción 2 · por cómo ha rendido" });
});

it("avisos: ninguno disponible, sin censura con imágenes y todos fallan", async () => {
  m.claude.mockRejectedValue(new Error("a"));
  m.chatgpt.mockRejectedValue(new Error("b"));
  await expect(charlar(pedido("auto"))).rejects.toThrow("b");
  m.ruta = [];
  await expect(charlar(pedido("auto"))).rejects.toThrow("No hay ningún modelo disponible");
  await expect(charlar(pedido("auto-sin-censura"))).rejects.toThrow("No hay modelos sin censura");
});
