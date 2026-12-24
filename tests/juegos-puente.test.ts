import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirPuente, argsLlamaJuegos, medidas, type MotorTexto, type Puente } from "@/servicios/juegos-puente";

/** Un «llama-server» falso: responde en flujo (SSE) como la API de OpenAI. Nada usa la tarjeta. */
let falso: http.Server;
let urlFalso = "";
const registro: string[] = [];

beforeAll(async () => {
  falso = http.createServer((req, res) => {
    let cuerpo = "";
    req.on("data", (d) => (cuerpo += d));
    req.on("end", () => {
      registro.push(`chat:${JSON.parse(cuerpo).messages[0].content}`);
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.write('data: {"choices":[{"delta":{"content":"ho"}}]}\n\n');
      setTimeout(() => {
        res.write('data: {"choices":[{"delta":{"content":"la"}}]}\n\n');
        res.end("data: [DONE]\n\n");
      }, 20);
    });
  });
  await new Promise<void>((ok) => falso.listen(0, "127.0.0.1", () => ok()));
  urlFalso = `http://127.0.0.1:${(falso.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((ok) => falso.close(() => ok())));

function motorFalso(): MotorTexto & { abierto: boolean } {
  const m = {
    abierto: false,
    async base() {
      if (!m.abierto) registro.push("abrir-texto");
      m.abierto = true;
      return urlFalso;
    },
    async cerrar() {
      if (m.abierto) registro.push("cerrar-texto");
      m.abierto = false;
    },
  };
  return m;
}

async function conPuente(fn: (p: Puente) => Promise<void>) {
  registro.length = 0;
  const motor = motorFalso();
  const p = await abrirPuente({
    motor,
    modelo: "qwen3.8-27b",
    dibujar: async (prompt, ancho, alto) => {
      registro.push(`dibujo-empieza:${prompt}:${ancho}x${alto}`);
      await new Promise((r) => setTimeout(r, 30));
      registro.push(`dibujo-termina:${prompt}`);
      return Buffer.from(`png-${prompt}`);
    },
  });
  try {
    await fn(p);
  } finally {
    await p.cerrar();
  }
}

const chat = (p: Puente, texto: string) =>
  fetch(`${p.url}/chat/completions`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ stream: true, messages: [{ role: "user", content: texto }] }) });
const dibujo = (p: Puente, prompt: string, size = "1024*1024") =>
  fetch(`${p.url}/images/generations`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ prompt, size, n: 1, response_format: "url" }) });

describe("puente local para OpenGame", () => {
  it("anuncia el modelo y pasa el texto en flujo tal cual", async () => {
    await conPuente(async (p) => {
      expect(p.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/v1$/);
      const modelos = (await (await fetch(`${p.url}/models`)).json()) as { data: { id: string }[] };
      expect(modelos.data[0]!.id).toBe("qwen3.8-27b");
      const r = await chat(p, "hola");
      expect(r.headers.get("content-type")).toMatch(/event-stream/);
      const t = await r.text();
      expect(t).toContain('"ho"');
      expect(t).toContain("[DONE]");
      expect(p.cuentas.textos).toBe(1);
    });
  });

  it("antes de dibujar cierra el modelo de texto, y dibuja de a uno aunque lleguen juntos", async () => {
    await conPuente(async (p) => {
      await (await chat(p, "antes")).text();
      const [a, b] = await Promise.all([dibujo(p, "gato"), dibujo(p, "perro", "2048x1024")]);
      const ja = (await a.json()) as { data: { b64_json: string }[] };
      const jb = (await b.json()) as { data: { b64_json: string }[] };
      expect(Buffer.from(ja.data[0]!.b64_json, "base64").toString()).toBe("png-gato");
      expect(Buffer.from(jb.data[0]!.b64_json, "base64").toString()).toBe("png-perro");
      await (await chat(p, "después")).text();
      expect(registro).toEqual([
        "abrir-texto", "chat:antes",
        "cerrar-texto", "dibujo-empieza:gato:1024x1024", "dibujo-termina:gato",
        "dibujo-empieza:perro:1536x768", "dibujo-termina:perro",
        "abrir-texto", "chat:después",
      ]);
      expect(p.cuentas.dibujos).toBe(2);
    });
  });

  it("lo que no conoce es 404 y un dibujo sin prompt es 400", async () => {
    await conPuente(async (p) => {
      expect((await fetch(`${p.url}/embeddings`, { method: "POST", body: "{}" })).status).toBe(404);
      expect((await dibujo(p, "  ")).status).toBe(400);
    });
  });
});

describe("medidas y argumentos", () => {
  it("lleva los tamaños a lo que Z-Image hace bien", () => {
    expect(medidas("1024*1024")).toEqual({ ancho: 1024, alto: 1024 });
    expect(medidas("2048x2048")).toEqual({ ancho: 1536, alto: 1536 });
    expect(medidas("1536*1024")).toEqual({ ancho: 1536, alto: 1024 });
    expect(medidas("100x100")).toEqual({ ancho: 512, alto: 512 });
    expect(medidas(undefined)).toEqual({ ancho: 1024, alto: 1024 });
  });

  it("llama.cpp sólo en 127.0.0.1, con plantilla para herramientas y caché en 8 bits", () => {
    const a = argsLlamaJuegos({ gguf: "/m.gguf", contexto: 65536, pensar: false }, 9999);
    expect(a.join(" ")).toContain("--host 127.0.0.1 --port 9999");
    expect(a).toContain("--jinja");
    expect(a.join(" ")).toContain("--cache-type-k q8_0 --cache-type-v q8_0");
    expect(a.join(" ")).toContain("--reasoning off");
    expect(argsLlamaJuegos({ gguf: "/m.gguf", contexto: 65536, pensar: true }, 1).join(" ")).toContain("--reasoning on");
  });

  it("usa las cabezas MTP con los Qwen3.8 y no con otros modelos", () => {
    expect(argsLlamaJuegos({ gguf: "/x/qwen3.8-27b.gguf", contexto: 65536, pensar: false }, 1).join(" ")).toContain("--spec-type draft-mtp");
    expect(argsLlamaJuegos({ gguf: "/m.gguf", contexto: 65536, pensar: false }, 1)).not.toContain("--spec-type");
  });

  it("Qwen4 deja sus expertos en la RAM y lleva MTP; los demás no", () => {
    const q = argsLlamaJuegos({ gguf: "/x/Qwen4-35B-A3B-UD-Q4_K_XL-00001-of-00002.gguf", contexto: 65536, pensar: false }, 1).join(" ");
    expect(q).toContain("--n-cpu-moe 24");
    expect(q).toContain("--lazy-mode on");
    expect(q).toContain("--spec-type draft-mtp");
    expect(argsLlamaJuegos({ gguf: "/x/Qwen3.8-27B-UD-IQ3_S.gguf", contexto: 65536, pensar: false }, 1)).not.toContain("--n-cpu-moe");
  });
});

describe("el puente sólo atiende al agente en esta computadora", () => {
  it("rechaza lo que viene de un navegador (Origin) o con otro Host (DNS rebinding)", async () => {
    const { pedidoLocal } = await import("@/servicios/juegos-puente");
    expect(pedidoLocal({ host: "127.0.0.1:4100" }, 4100)).toBe(true);
    expect(pedidoLocal({ host: "localhost:4100" }, 4100)).toBe(true);
    expect(pedidoLocal({ host: "127.0.0.1:4100", origin: "https://otra.pagina" }, 4100)).toBe(false);
    expect(pedidoLocal({ host: "127.0.0.1:4100", origin: "null" }, 4100)).toBe(false);
    expect(pedidoLocal({ host: "atacante.com:4100" }, 4100)).toBe(false);
    expect(pedidoLocal({ host: "127.0.0.1:9999" }, 4100)).toBe(false);
    expect(pedidoLocal({}, 4100)).toBe(false);
  });
});
