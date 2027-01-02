import { expect, it } from "vitest";
import { alternativaCharla, relevoPorCuota } from "../src/servicios/shady/continuar-cuota";

const astra = "chatgpt:gpt-6.3-astra";
const opus = "claude:opus";
const ambos = [astra, opus];

it("ofrece el otro proveedor disponible sin reactivar modelos ocultos ni enviar trabajo local", () => {
  expect(alternativaCharla(opus, "usage_limit_reached", ambos, [])?.id).toBe(astra);
  expect(alternativaCharla(astra, "Se agotó la cuota", ambos, [])?.id).toBe(opus);
  expect(alternativaCharla(opus, "429", ambos, [astra])).toBeNull();
  expect(alternativaCharla(opus, "429", [opus], [])).toBeNull();
  expect(alternativaCharla("lms:local", "429", ambos, [])).toBeNull();
  expect(alternativaCharla(astra, "context limit reached", ambos, [])).toBeNull();
});

it("no reactiva tareas bloqueadas, activas o con mensajes ajenos al límite", () => {
  const t = { estado: "error", modelo: "opus" };
  const aviso = { tipo: "aviso", texto: "Se agotó la cuota." };
  expect(relevoPorCuota(t, aviso)?.modelo).toBe(astra);
  expect(relevoPorCuota({ ...t, bloqueo: "conflicto" }, aviso)).toBeNull();
  expect(relevoPorCuota({ ...t, estado: "trabajando" }, aviso)).toBeNull();
  expect(relevoPorCuota(t, { ...aviso, tipo: "texto" })).toBeNull();
});
