import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import {
  elegirModeloMagnitude,
  magnitudeVivo,
  nombreMagnitude,
  ordenarMagnitude,
  modelosMagnitude,
  preguntarMagnitude,
} from "@/servicios/magnitude-local";
import { rutaDe } from "@/servicios/modelos-ia";

const IDS = ["unsloth/Qwen4-35B-A3B-GGUF:UD-Q4_K_XL", "unsloth/Qwen3.8-Flash-Next-GGUF:UD-Q4_K_XL", "unsloth/gemma-4-12B-it-qat-GGUF:UD-Q4_K_XL"];

describe("Magnitude: elegir el modelo", () => {
  afterEach(() => {
    delete process.env.GEEPER_MAGNITUDE_MODELO;
  });

  it("ordena del más capaz al menos", () => {
    expect(ordenarMagnitude(IDS)[0]).toContain("Flash-Next");
    expect(ordenarMagnitude(IDS)[1]).toContain("Qwen4");
  });

  it("«auto» toma el más capaz; un nombre parcial elige ése; uno que no está, ninguno", () => {
    expect(elegirModeloMagnitude(IDS, "auto")).toContain("Flash-Next");
    expect(elegirModeloMagnitude(IDS, "gemma")).toContain("gemma");
    expect(elegirModeloMagnitude(IDS, "deepseek")).toBeNull();
    expect(elegirModeloMagnitude([], "auto")).toBeNull();
  });

  it("GEEPER_MAGNITUDE_MODELO fija el de «auto»", () => {
    process.env.GEEPER_MAGNITUDE_MODELO = "qwen4";
    expect(elegirModeloMagnitude(IDS)).toContain("Qwen4");
  });

  it("nombra los modelos sin la ruta ni la cuantización", () => {
    expect(nombreMagnitude("unsloth/Qwen3.8-Flash-Next-GGUF:UD-Q4_K_XL")).toBe("Qwen3.8 Flash Next");
    expect(nombreMagnitude("local:qwen3.8-flash-next-q4_k_m:517a276ac7d3")).toBe("Qwen3.8 Flash Next");
    expect(nombreMagnitude("local:qwen4-35b-a3b-iq3_xxs:0a1b")).toBe("Qwen4 35B A3B");
  });

  it("el selector acepta un modelo de Magnitude y no rutas raras", () => {
    const porDefecto = { ollama: "gemma4:26b" };
    expect(rutaDe("magnitude:auto", porDefecto)).toEqual({ gguf: "magnitude:auto", ollama: "gemma4:26b" });
    expect(rutaDe("magnitude:unsloth/Qwen3.8-Flash-Next-GGUF:UD-Q4_K_XL", porDefecto).gguf).toBe("magnitude:unsloth/Qwen3.8-Flash-Next-GGUF:UD-Q4_K_XL");
    expect(rutaDe("magnitude:a b", porDefecto)).toEqual(porDefecto);
  });
});

describe("Magnitude: pedir a un servicio abierto (falso, sin GPU)", () => {
  let servidor: Server;
  const pedidos: { model?: string; response_format?: unknown }[] = [];
  let listaVacia = false;

  beforeAll(async () => {
    servidor = createServer((req, res) => {
      if (req.url === "/health") return res.end("ok");
      if (req.url === "/inference/v1/models") return res.end(JSON.stringify({ data: listaVacia ? [] : IDS.map((id) => ({ id })) }));
      if (req.url === "/inference/v1/chat/completions") {
        let cuerpo = "";
        req.on("data", (d) => (cuerpo += d));
        req.on("end", () => {
          pedidos.push(JSON.parse(cuerpo));
          res.end(JSON.stringify({ choices: [{ message: { content: '{"titulos":["a"]}' } }] }));
        });
        return;
      }
      res.statusCode = 404;
      res.end();
    });
    await new Promise<void>((ok) => servidor.listen(0, "127.0.0.1", ok));
    process.env.GEEPER_MAGNITUDE_URL = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    delete process.env.GEEPER_MAGNITUDE_URL;
    await new Promise((ok) => servidor.close(ok));
  });

  it("recién abierto, una lista vacía no queda guardada", async () => {
    listaVacia = true;
    try {
      expect(await modelosMagnitude()).toEqual([]);
    } finally {
      listaVacia = false;
    }
    expect((await modelosMagnitude())[0]).toContain("Flash-Next");
  });

  it("responde con el más capaz y pide JSON", async () => {
    expect(await magnitudeVivo()).toBe(true);
    const r = await preguntarMagnitude("hola", { timeout: 10_000, modelo: "auto" });
    expect(r).toBe('{"titulos":["a"]}');
    expect(pedidos.at(-1)?.model).toContain("Flash-Next");
    expect(pedidos.at(-1)?.response_format).toEqual({ type: "json_object" });
  });

  it("sin modelo elegido, un pedido corto no va a Magnitude", async () => {
    const antes = pedidos.length;
    expect(await preguntarMagnitude("corto", { timeout: 600_000 })).toBeNull();
    expect(pedidos.length).toBe(antes);
  });

  it("un pedido largo con tiempo de sobra sí va", async () => {
    expect(await preguntarMagnitude("x".repeat(7000), { timeout: 600_000 })).toBe('{"titulos":["a"]}');
  });

  it("un modelo que no está devuelve null para seguir con lo de siempre", async () => {
    const log: string[] = [];
    expect(await preguntarMagnitude("hola", { timeout: 10_000, modelo: "deepseek", log: (l) => log.push(l) })).toBeNull();
    expect(log.join(" ")).toContain("no tiene");
  });

  it("GEEPER_MAGNITUDE=0 lo apaga", async () => {
    process.env.GEEPER_MAGNITUDE = "0";
    try {
      expect(await preguntarMagnitude("hola", { timeout: 10_000, modelo: "auto" })).toBeNull();
    } finally {
      delete process.env.GEEPER_MAGNITUDE;
    }
  });
});

describe("modelos completos en el disco", () => {
  it("cuenta un GGUF en partes sólo con todas, y deja fuera borradores, mmproj y descargas a medias", async () => {
    const { modelosCompletos } = await import("@/servicios/magnitude-local");
    const d = "/m/DeepSeek-V4.1-Flash-1214-UD-IQ2_XXS";
    const q = "/m/Qwen3.8-Flash-Next-UD-Q4_K_XL";
    const archivos = [
      `${d}-00001-of-00003.gguf`, `${d}-00002-of-00003.gguf`, `${d}-00003-of-00003.gguf.part`,
      `${q}-00001-of-00002.gguf`, `${q}-00002-of-00002.gguf`,
      "/m/mmproj-F16.gguf", "/m/MTP/mtp-Qwen3.8-Flash-Next-shared-Q8_0.gguf", "/m/dspark-DeepSeek-V4.1-Flash-1214-Q8_0.gguf",
    ];
    expect(modelosCompletos(archivos)).toEqual([`${q}-00001-of-00002.gguf`]);
    expect(modelosCompletos([...archivos, `${d}-00003-of-00003.gguf`])).toContain(`${d}-00001-of-00003.gguf`);
  });
});

describe("clave estable de cada modelo de Magnitude", () => {
  it("sale del archivo y casa con el id del servicio", async () => {
    const { claveMagnitude, elegirModeloMagnitude } = await import("@/servicios/magnitude-local");
    expect(claveMagnitude("/m/DeepSeek-V4.1-Flash-1214-UD-IQ2_XXS-00001-of-00006.gguf")).toBe("deepseek-v4.1-flash-1214");
    expect(claveMagnitude("Qwen3.8-Flash-Next-UD-Q4_K_XL-00001-of-00004.gguf")).toBe("qwen3.8-flash-next");
    const ids = ["local:deepseek-v4.1-flash-1214-q8_0:9c24800adf2f", "local:qwen3.8-flash-next-q4_k_m:517a276ac7d3"];
    expect(elegirModeloMagnitude(ids, "qwen3.8-flash-next")).toBe(ids[1]);
    expect(elegirModeloMagnitude(ids, "deepseek-v4.1-flash-1214")).toBe(ids[0]);
  });
});
