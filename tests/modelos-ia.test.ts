import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { promptGuion } from "@/servicios/guion";
import { argsAdaptadorCodigo, argsServidor, DEEPSEEK_LIBRE, LLAMA_MODELO, QWEN4_CODIGO, QWEN4_GGUF } from "@/servicios/llama-local";
import { modelosLocales, opcionesDe, rutaDe } from "@/servicios/modelos-ia";
import { argsChat } from "@/lib/programa-chat-texto";

vi.mock("node:fs", async (original) => {
  const fs = await original<typeof import("node:fs")>();
  return { ...fs, existsSync: vi.fn(fs.existsSync), readdirSync: vi.fn(fs.readdirSync) };
});

const POR_DEFECTO = { nube: "rapido" as const, ollama: "gemma4:26b" };

describe("modelos de IA elegibles", () => {
  it("aplica el LoRA de Flash 1214 sólo al elegir la variante abliterada", () => {
    const ruta = rutaDe(DEEPSEEK_LIBRE, POR_DEFECTO);
    expect(ruta.gguf).toBe(DEEPSEEK_LIBRE);
    const args = argsServidor(8192, ruta.gguf!);
    expect(args.slice(0, 4)).toEqual([
      "-m", expect.stringContaining("DeepSeek-V4.1-Flash-1214-UD-IQ2_XXS-00001-of-00006.gguf"),
      "--lora", expect.stringContaining("DeepSeek-V4.1-Flash-1214-abliterated.gguf"),
    ]);
    expect(argsServidor(8192)).not.toContain("--lora");
    expect(rutaDe("magnitude:deepseek-v4.1-flash-1214", POR_DEFECTO).gguf).toBe("magnitude:deepseek-v4.1-flash-1214");
  });

  it("Qwen4 Coding abre el Qwen4 de siempre con el adaptador y los expertos en la RAM", async () => {
    vi.mocked(existsSync).mockImplementation((p) => /Qwen4-35B/.test(String(p)));
    try {
      expect(rutaDe(QWEN4_CODIGO, POR_DEFECTO).gguf).toBe(QWEN4_CODIGO);
      const args = argsServidor(8192, QWEN4_CODIGO);
      expect(args.slice(0, 4)).toEqual(["-m", QWEN4_GGUF, "--lora", expect.stringContaining("Qwen4-35B-A3B-Fable-5-Coding.gguf")]);
      expect(args).toEqual(expect.arrayContaining(["--n-cpu-moe", "draft-mtp"]));
      expect(argsAdaptadorCodigo("/otro/Qwen4-35B-A3B-abliterated.gguf")).toEqual([]);
      vi.stubEnv("GEEPER_ADAPTADOR_CODIGO", "0");
      expect(argsAdaptadorCodigo(QWEN4_GGUF)).toEqual([]);
    } finally {
      vi.unstubAllEnvs();
      vi.mocked(existsSync).mockReset();
    }
  });

  it("un GGUF partido sale una sola vez, por su primera parte, y el de programar no va en las tareas de escribir", async () => {
    vi.mocked(existsSync).mockReturnValue(true);
    vi.mocked(readdirSync).mockReturnValue(["M-00001-of-00002.gguf", "M-00002-of-00002.gguf", "N.gguf"] as never);
    try {
      expect((await modelosLocales()).map((m) => m.id).filter((id) => id.startsWith("gguf:") && !/Flash/.test(id)).sort())
        .toEqual(["gguf:M-00001-of-00002.gguf", "gguf:N.gguf", QWEN4_CODIGO]);
      expect((await opcionesDe("invitacion")).map((m) => m.id)).not.toContain(QWEN4_CODIGO);
    } finally {
      vi.mocked(existsSync).mockReset();
      vi.mocked(readdirSync).mockReset();
    }
  });

  it("«auto» deja la tarea como estaba", () => {
    expect(rutaDe("auto", POR_DEFECTO)).toEqual(POR_DEFECTO);
  });

  it("un modelo local no sale de la PC", () => {
    expect(rutaDe("ollama:qwen3:14b", POR_DEFECTO)).toEqual({ gguf: null, ollama: "qwen3:14b" });
    expect(rutaDe("gguf:otro.gguf", POR_DEFECTO)).toEqual({ gguf: path.join(path.dirname(LLAMA_MODELO), "otro.gguf"), ollama: "gemma4:26b" });
  });

  it("no acepta rutas como nombre de GGUF", () => {
    expect(rutaDe("gguf:../../x.gguf", POR_DEFECTO)).toEqual(POR_DEFECTO);
  });

  it("lo que lleva datos de personas no ofrece la nube, y lo fijo muestra su único modelo", async () => {
    expect((await opcionesDe("invitacion")).some((o) => o.id.startsWith("nube:"))).toBe(false);
    expect(await opcionesDe("musica")).toEqual([{ id: "auto", nombre: "ACE-Step 1.5 Turbo" }]);
  });

  it("el modelo de Claude sólo se pasa si la persona eligió uno", () => {
    const base = { pedido: "x", config: "c", nombre: "n", carpeta: "d", sesion: "s", nueva: true };
    expect(argsChat(base)).not.toContain("--model");
    expect(argsChat({ ...base, modelo: "opus" })).toEqual(expect.arrayContaining(["--model", "opus"]));
  });
});

describe("guion de «Nuevo video»", () => {
  it("el pedido lleva el tema, el idioma y lo que pide la plantilla", () => {
    const mpt = { video_language: "es", paragraph_number: 2, video_script_prompt: "Tono alegre." } as Parameters<typeof promptGuion>[1];
    const p = promptGuion("Cafés de especialidad", mpt);
    expect(p).toContain("Tema: Cafés de especialidad");
    expect(p).toContain("Párrafos: 2.");
    expect(p).toContain("Tono alegre.");
  });
});
