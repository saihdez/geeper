import { describe, expect, it } from "vitest";
import {
  actualizarFuente, cambiarAgregado, claudeYaEnLista, elegirArchivoHf, esNuevo, estadoVacio, filtrarHf, idsClaude,
  leerEstadoCatalogo, nombreClaude, nombreModelo, nvidiaConversa, ordenarPorFecha, tocaRevisar,
} from "@/servicios/shady/catalogo-modelos";

const T1 = "2026-12-01T00:00:00.000Z";
const T2 = "2026-12-10T00:00:00.000Z";
const T3 = "2026-12-12T00:00:00.000Z";

describe("catálogo de modelos nuevos para el selector de ShadyAI", () => {
  it("la primera vez de cada fuente no avisa; lo que aparece después, sí, hasta abrir la lista", () => {
    let e = actualizarFuente(estadoVacio(T1), "nvidia", [{ id: "a/viejo", nombre: "Viejo" }], T1);
    expect(esNuevo(e, "nvidia", "a/viejo")).toBe(false);
    e = actualizarFuente(e, "nvidia", [{ id: "a/viejo", nombre: "Viejo" }, { id: "b/nuevo", nombre: "Nuevo" }], T2);
    expect(e.fuentes.nvidia?.vistos["a/viejo"]).toBe(T1);
    expect(esNuevo(e, "nvidia", "b/nuevo")).toBe(true);
    // Otra fuente que se revisa por primera vez más tarde tampoco avisa de todo lo que ya tenía.
    e = actualizarFuente(e, "claude", [{ id: "claude-opus-5-5", nombre: "Opus" }], T2);
    expect(esNuevo(e, "claude", "claude-opus-5-5")).toBe(false);
    expect(esNuevo({ ...e, avisado: T3 }, "nvidia", "b/nuevo")).toBe(false);
  });

  it("ordena de lo más nuevo a lo más viejo", () => {
    expect(ordenarPorFecha([{ nombre: "a", desde: T1 }, { nombre: "b", desde: T3 }, { nombre: "c", desde: T2 }]).map((x) => x.nombre)).toEqual(["b", "c", "a"]);
  });

  it("agregar y quitar con el prefijo de su fuente", () => {
    const e = cambiarAgregado(estadoVacio(T1), "nvidia:moonshotai/kimi-k3.1-pro", true);
    expect(e.agregados).toEqual(["nvidia:moonshotai/kimi-k3.1-pro"]);
    expect(cambiarAgregado(e, "nvidia:moonshotai/kimi-k3.1-pro", false).agregados).toEqual([]);
  });

  it("pasa el archivo de antes (sólo NVIDIA) sin perder lo visto ni lo agregado", () => {
    const e = leerEstadoCatalogo({ v: 1, vistos: { "a/x": T1 }, base: T1, avisado: T1, agregados: ["a/x"], revisado: T1 });
    expect(e?.fuentes.nvidia?.vistos).toEqual({ "a/x": T1 });
    expect(e?.agregados).toEqual(["nvidia:a/x"]);
    expect(leerEstadoCatalogo({ otra: 1 })).toBeNull();
  });

  it("vuelve a consultar cada fuente cada 6 horas", () => {
    const e = actualizarFuente(estadoVacio(T1), "nvidia", [], T1);
    expect(tocaRevisar(e, "nvidia", new Date("2026-12-01T05:00:00Z"))).toBe(false);
    expect(tocaRevisar(e, "nvidia", new Date("2026-12-01T07:00:00Z"))).toBe(true);
    expect(tocaRevisar(e, "claude", new Date("2026-12-01T05:00:00Z"))).toBe(true);
  });
});

describe("cada fuente", () => {
  it("nombres legibles", () => {
    expect(nombreModelo("moonshotai/kimi-k3.1-pro")).toBe("Kimi K3.1 Pro");
    expect(nombreModelo("z-ai/glm-5.3-flash")).toBe("GLM 5.3 Flash");
    expect(nombreModelo("unsloth/Qwen4-35B-A3B-GGUF")).toBe("Qwen4 35B A3B");
    expect(nombreModelo("unsloth/DeepSeek-V4.1-Flash-1214-GGUF")).toBe("DeepSeek V4.1 Flash 1214");
    expect(nombreClaude("claude-opus-5-5")).toBe("Claude Opus 5.5");
    expect(nombreClaude("claude-haiku-4")).toBe("Claude Haiku 4");
  });

  it("NVIDIA: sólo los que conversan y no están fijos", () => {
    for (const id of ["moonshotai/kimi-k3.1-pro", "z-ai/glm-5.3-flash", "stepfun-ai/step-5-preview"]) expect(nvidiaConversa(id)).toBe(true);
    for (const id of ["nvidia/nemotron-3.5-embed-8b", "nvidia/ai-synthetic-video-detector", "fastino/gliner2-pii", "nvidia/nemotron-3-ultra-550b-a55b"]) expect(nvidiaConversa(id)).toBe(false);
  });

  it("Claude: los ids de la página, sin los de fecha; el más nuevo de cada familia ya está por su alias", () => {
    const pagina = "Use `claude-opus-5-5` or `claude-opus-5-5-20261101`, `claude-sonnet-5-5`, `claude-opus-4-1`, `claude-haiku-4-5`.";
    const ids = idsClaude(pagina);
    expect(ids.sort()).toEqual(["claude-haiku-4-5", "claude-opus-4-1", "claude-opus-5-5", "claude-sonnet-5-5"]);
    const ya = claudeYaEnLista(ids, ["claude-haiku-4-5"]);
    expect([...ya].sort()).toEqual(["claude-haiku-4-5", "claude-opus-5-5", "claude-sonnet-5-5"]);
  });

  it("Hugging Face: sólo los que conversan, con uso y recientes", () => {
    const ahora = new Date("2026-12-16T00:00:00Z");
    const lista = filtrarHf([
      { id: "u/a", pipeline_tag: "text-generation", downloads: 9000, createdAt: "2026-12-01" },
      { id: "u/imagen", pipeline_tag: "text-to-image", downloads: 9000, createdAt: "2026-12-01" },
      { id: "u/pocos", pipeline_tag: "text-generation", downloads: 10, createdAt: "2026-12-01" },
      { id: "u/viejo", pipeline_tag: "text-generation", downloads: 9000, createdAt: "2025-01-01" },
    ], ahora);
    expect(lista.map((m) => m.id)).toEqual(["u/a"]);
  });

  it("Hugging Face: la mejor versión que entra, con todas sus partes, sin visión ni borradores", () => {
    const g = 1e9;
    const archivos = [
      { path: "mmproj-F16.gguf", size: 0.9 * g },
      { path: "MTP/mtp-M-Q4_K.gguf", size: 1.6 * g },
      { path: "UD-Q4_K_XL/M-UD-Q4_K_XL-00001-of-00002.gguf", size: 15 * g },
      { path: "UD-Q4_K_XL/M-UD-Q4_K_XL-00002-of-00002.gguf", size: 8 * g },
      { path: "UD-IQ3_XXS/M-UD-IQ3_XXS.gguf", size: 14 * g },
    ];
    expect(elegirArchivoHf(archivos, 26)).toEqual({ partes: ["UD-Q4_K_XL/M-UD-Q4_K_XL-00001-of-00002.gguf", "UD-Q4_K_XL/M-UD-Q4_K_XL-00002-of-00002.gguf"], final: "M-UD-Q4_K_XL.gguf", gb: 23 });
    expect(elegirArchivoHf(archivos, 20)?.final).toBe("M-UD-IQ3_XXS.gguf");
    expect(elegirArchivoHf(archivos, 5)).toBeNull();
  });
});
