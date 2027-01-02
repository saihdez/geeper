import { afterAll, beforeEach, expect, it, vi } from "vitest";
import { rmSync } from "node:fs";
import { charlar, rendimiento } from "../scripts/shady/charla";
import { PedidoCharla } from "@/servicios/shady/texto";

const { preguntarLlama, liberar, reservar } = vi.hoisted(() => {
  const liberar = vi.fn();
  return { preguntarLlama: vi.fn(), liberar, reservar: vi.fn(async () => ({ liberar })) };
});
const temporal = vi.hoisted(async () => ({
  DATOS: (await import("node:fs")).mkdtempSync((await import("node:os")).tmpdir() + "/shady-cancelada-"),
}));
vi.mock("../scripts/shady/datos", () => temporal);
vi.mock("../scripts/shady/lista-repos", () => ({ repos: () => ({}) }));
vi.mock("../scripts/shady/gpu-charla", () => ({ reservarParaCharla: reservar }));
vi.mock("@/servicios/llama-local", async (original) => ({ ...(await original<object>()), llamaDisponible: () => true, preguntarLlama }));
vi.mock("@/servicios/modelos-ia", () => ({
  rutaDe: () => ({ gguf: "lms:prueba" }), modelosClaude: async () => [], modelosChatgpt: async () => [],
  modelosLocales: async () => [{ id: "lms:uno-abliterated" }, { id: "lms:dos-abliterated" }],
}));
afterAll(async () => rmSync((await temporal).DATOS, { recursive: true, force: true }));
beforeEach(() => vi.clearAllMocks());

const pedido = (motor: string) => PedidoCharla.parse({ modo: "charlar", motor, mensajes: [{ rol: "persona", texto: "hola" }] });

it.each(["lms:prueba", "auto-sin-censura"])("al cancelar corta la respuesta local, suelta la tarjeta y no prueba otro modelo (%s)", async (motor) => {
  const control = new AbortController();
  preguntarLlama.mockImplementation((_: string, op: { signal: AbortSignal }) => new Promise((_, mal) => {
    op.signal.addEventListener("abort", () => mal(op.signal.reason), { once: true });
    control.abort(new Error("cancelado"));
  }));
  const antes = JSON.stringify(rendimiento.modelos);
  await expect(charlar(pedido(motor), control.signal)).rejects.toThrow("cancelado");
  expect(preguntarLlama).toHaveBeenCalledOnce();
  expect(liberar).toHaveBeenCalledOnce();
  expect(JSON.stringify(rendimiento.modelos)).toBe(antes);
});

it("si ya no espera nadie cuando llega el turno, no carga el modelo", async () => {
  await expect(charlar(pedido("lms:prueba"), AbortSignal.abort(new Error("cancelado")))).rejects.toThrow("cancelado");
  expect(preguntarLlama).not.toHaveBeenCalled();
  expect(liberar).toHaveBeenCalledOnce();
});
