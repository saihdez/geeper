import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { BotonBorrar, fasesTarea, puedeSeguirLightning, sinRepetir, type Evento, type Tarea } from "@/components/shady-detalle";

const tarea = (estado: Tarea["estado"], extra: Partial<Tarea> = {}): Tarea => ({ id: "t1", repo: "geeper", rama: "r", estado, pedido: "p", eventos: 0, ...extra });
const ids = (f: ReturnType<typeof fasesTarea>) => ({
  integrada: f.integrada, abierta: !!f.abierta, trabajando: !!f.trabajando, sinIntegrar: f.sinIntegrar, cerrada: !!f.cerrada, conCompositor: !!f.conCompositor,
});

it.each([
  ["lista", {}, false, { integrada: false, abierta: true, trabajando: false, sinIntegrar: true, cerrada: false, conCompositor: true }],
  ["error", { bloqueo: "Conflicto" }, false, { integrada: false, abierta: true, trabajando: false, sinIntegrar: true, cerrada: false, conCompositor: false }],
  ["trabajando", {}, false, { integrada: false, abierta: false, trabajando: true, sinIntegrar: true, cerrada: false, conCompositor: true }],
  ["integrada", {}, false, { integrada: true, abierta: false, trabajando: false, sinIntegrar: false, cerrada: true, conCompositor: false }],
  ["integrada", {}, true, { integrada: true, abierta: false, trabajando: false, sinIntegrar: false, cerrada: true, conCompositor: true }],
  ["integrada", { pc: true }, true, { integrada: false, abierta: false, trabajando: false, sinIntegrar: false, cerrada: true, conCompositor: false }],
  ["descartada", {}, true, { integrada: false, abierta: false, trabajando: false, sinIntegrar: false, cerrada: true, conCompositor: false }],
] as const)("fases de una tarea %s %j (afinando: %s)", (estado, extra, afinando, esperado) => {
  expect(ids(fasesTarea(tarea(estado, extra), afinando))).toEqual(esperado);
});

it("sin datos de la tarea no muestra ninguna parte", () => {
  expect(ids(fasesTarea(null, true))).toEqual({ integrada: false, abierta: false, trabajando: false, sinIntegrar: false, cerrada: false, conCompositor: false });
});

it("no repite el texto final que vuelve en el evento de fin o de error", () => {
  const eventos: Evento[] = [{ tipo: "texto", texto: "Listo " }, { tipo: "fin", texto: "Listo" }, { tipo: "texto", texto: "otro" }, { tipo: "error", texto: "distinto" }];
  expect(eventos.map((_, i) => sinRepetir(eventos, i))).toEqual([false, true, true, true]);
});

it("Borrar pide confirmación y bloquea los botones mientras borra", () => {
  const html = (borrando: "preguntar" | "borrando" | null, sinIntegrar = false) =>
    renderToStaticMarkup(createElement(BotonBorrar, { borrando, cambiar: () => {}, borrar: () => {}, sinIntegrar }));
  expect(html(null)).toContain(">Borrar<");
  expect(html("preguntar", true)).not.toContain("disabled");
  expect((html("borrando").match(/disabled/g) ?? []).length).toBe(2);
  expect(html("preguntar", true)).not.toBe(html("preguntar", false));
});

it("ofrece seguir con Lightning sólo si Ultra se cortó por la conexión y la conversación cabe", () => {
  const cortada = tarea("error", { modelo: "nemotron-ultra", contexto: { usado: 119_999, tope: 200_000 } });
  const corte: Evento[] = [{ tipo: "error", texto: "Se perdió la conexión" }];
  const codigo = ["nemotron-ultra", "nemotron-lightning"];
  expect(puedeSeguirLightning(cortada, corte, codigo)).toBe(true);
  expect(puedeSeguirLightning({ ...cortada, contexto: undefined }, corte, codigo)).toBe(true);
  expect(puedeSeguirLightning({ ...cortada, contexto: { usado: 120_000, tope: 200_000 } }, corte, codigo)).toBe(false);
  expect(puedeSeguirLightning({ ...cortada, estado: "lista" }, corte, codigo)).toBe(false);
  expect(puedeSeguirLightning({ ...cortada, bloqueo: "Conflicto" }, corte, codigo)).toBe(false);
  expect(puedeSeguirLightning({ ...cortada, modelo: "chatgpt:x" }, corte, codigo)).toBe(false);
  expect(puedeSeguirLightning(cortada, corte, ["nemotron-ultra"])).toBe(false);
  expect(puedeSeguirLightning(cortada, corte, undefined)).toBe(false);
  expect(puedeSeguirLightning(cortada, [...corte, { tipo: "texto", texto: "conexión" }], codigo)).toBe(false);
  expect(puedeSeguirLightning(cortada, [{ tipo: "error", texto: "Falta un archivo" }], codigo)).toBe(false);
});
