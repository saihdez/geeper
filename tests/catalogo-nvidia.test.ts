import { describe, expect, it } from "vitest";
import { actualizarCatalogo, cambiarAgregado, listaCatalogo, nombreModelo, opcionesAgregadas, sirveParaConversar, tocaRevisar } from "@/lib/shady/catalogo-nvidia";

const T1 = "2026-12-01T00:00:00.000Z";
const T2 = "2026-12-10T00:00:00.000Z";
const T3 = "2026-12-12T00:00:00.000Z";

describe("modelos nuevos de NVIDIA en el selector de ShadyAI", () => {
  it("nombres legibles", () => {
    expect(nombreModelo("moonshotai/kimi-k3.1-pro")).toBe("Kimi K3.1 Pro");
    expect(nombreModelo("z-ai/glm-5.3-flash")).toBe("GLM 5.3 Flash");
    expect(nombreModelo("openai/gpt-oss-120b")).toBe("GPT OSS 120B");
    expect(nombreModelo("deepseek-ai/deepseek-v4.1-flash")).toBe("DeepSeek V4.1 Flash");
  });

  it("deja fuera lo que no conversa y los dos Nemotron que ya están fijos", () => {
    expect(sirveParaConversar("moonshotai/kimi-k3.1-pro")).toBe(true);
    for (const id of ["nvidia/nemotron-3.5-embed-8b", "nvidia/llama-3.1-nemotron-safety-guard-8b-v3", "nvidia/nemotron-3-ultra-550b-a55b", "bigcode/starcoder2-15b"]) expect(sirveParaConversar(id)).toBe(false);
  });

  it("la primera vez no avisa de nada; lo que aparece después, sí, y va primero", () => {
    const e1 = actualizarCatalogo(null, ["a/viejo", "nvidia/nemotron-3.5-embed-8b"], T1);
    expect(Object.keys(e1.vistos)).toEqual(["a/viejo"]);
    expect(listaCatalogo(e1, ["a/viejo"]).filter((m) => m.nuevo)).toEqual([]);
    const e2 = actualizarCatalogo(e1, ["a/viejo", "b/nuevo"], T2);
    expect(e2.vistos["a/viejo"]).toBe(T1);
    const lista = listaCatalogo(e2, ["a/viejo", "b/nuevo"]);
    expect(lista.map((m) => [m.id, m.nuevo])).toEqual([["b/nuevo", true], ["a/viejo", false]]);
  });

  it("abrir la lista apaga el aviso; agregar uno lo suma al selector", () => {
    let e = actualizarCatalogo(actualizarCatalogo(null, ["a/viejo"], T1), ["a/viejo", "b/nuevo"], T2);
    e = { ...e, avisado: T3 };
    expect(listaCatalogo(e, ["a/viejo", "b/nuevo"]).some((m) => m.nuevo)).toBe(false);
    e = cambiarAgregado(e, "b/nuevo", true);
    expect(opcionesAgregadas(e)).toEqual([{ id: "nvidia:b/nuevo", nombre: "Nuevo (internet, gratis)" }]);
    expect(cambiarAgregado(e, "b/nuevo", false).agregados).toEqual([]);
  });

  it("un agregado que NVIDIA retira sigue en la lista para poder quitarlo", () => {
    const e = cambiarAgregado(actualizarCatalogo(null, ["a/x"], T1), "a/x", true);
    expect(listaCatalogo(e, []).map((m) => m.id)).toEqual(["a/x"]);
  });

  it("vuelve a preguntar a NVIDIA cada 6 horas", () => {
    const e = actualizarCatalogo(null, [], T1);
    expect(tocaRevisar(e, new Date("2026-12-01T05:00:00Z"))).toBe(false);
    expect(tocaRevisar(e, new Date("2026-12-01T07:00:00Z"))).toBe(true);
    expect(tocaRevisar(null, new Date())).toBe(true);
  });
});

describe("la charla acepta los modelos agregados de NVIDIA", () => {
  it("nvidia:<org>/<modelo> es un motor válido; otra cosa no", async () => {
    const { PedidoCharla } = await import("@/lib/shady/texto");
    const base = { modo: "charlar", mensajes: [{ rol: "persona", texto: "hola" }] };
    expect(PedidoCharla.safeParse({ ...base, motor: "nvidia:moonshotai/kimi-k3.1-pro" }).success).toBe(true);
    expect(PedidoCharla.safeParse({ ...base, motor: "nvidia:../../x" }).success).toBe(false);
  });

  it("deja fuera detectores, filtros de datos personales y enrutadores", () => {
    for (const id of ["nvidia/ai-synthetic-video-detector", "fastino/gliner2-pii", "perplexity-ai/pplx-decider-v1.3", "nvidia/ising-calibration-1.5-31b"]) expect(sirveParaConversar(id)).toBe(false);
    for (const id of ["z-ai/glm-5.3-flash", "stepfun-ai/step-5-preview", "minimaxai/minimax-m3.1-flash"]) expect(sirveParaConversar(id)).toBe(true);
  });
});
