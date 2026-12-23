import { createServer } from "node:http";
import { once } from "node:events";
import { afterEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { revisarFormato, erroresDeFormato, analisisComplejo, consultarHarness, harnessDisponible } from "@/servicios/deepseek-harness";

afterEach(() => vi.unstubAllEnvs());

it("reserva el análisis para consultas complejas con contexto", () => {
  expect(analisisComplejo("Analiza este título")).toBe(false);
  expect(analisisComplejo("analiza " + "x".repeat(3000) + "hola")).toBe(false);
  expect(analisisComplejo("x".repeat(3000) + " compara estos dos diseños")).toBe(true);
});

it("detecta sólo errores del contrato y reconoce la última petición de ShadyAI", () => {
  const errores = erroresDeFormato(z.object({ titulo: z.string() }));
  expect(errores('{"titulo":1}')).toContain("titulo");
  expect(errores('{"titulo":"Bien"}')).toBeNull();
  expect(errores("texto")).toContain("JSON");
  expect(analisisComplejo("contexto".repeat(400) + "\n\nPersona: Analiza " + "x".repeat(2000))).toBe(true);
  expect(analisisComplejo("contexto".repeat(400) + "Analiza esto\n\nPersona: Hola")).toBe(false);
});

it("respeta el apagado y la cancelación", async () => {
  vi.stubEnv("GEEPER_DSH", "0");
  const control = new AbortController();
  const op = { puerto: 1, contexto: 8192, texto: "texto", modo: "analisis" as const, signal: control.signal };
  expect(await consultarHarness(op)).toBeNull();
  control.abort();
  await expect(consultarHarness(op)).rejects.toMatchObject({ name: "AbortError" });
});

it.skipIf(!harnessDisponible() || process.env.GEEPER_PROBAR_DSH !== "1")("usa el SDK real sin herramientas, con un servidor de texto local", async () => {
  const llamadas: { url?: string; tools?: unknown[]; system: unknown; messages: unknown }[] = [];
  const server = createServer(async (req, res) => {
    let json = "";
    for await (const chunk of req) json += chunk;
    llamadas.push({ url: req.url, ...JSON.parse(json) });
    res.writeHead(200, { "content-type": "text/event-stream" });
    const eventos = [
      { type: "message_start", message: { id: "msg_1", type: "message", role: "assistant", model: "local", content: [], usage: { input_tokens: 4, output_tokens: 0 } } },
      { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
      { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: '{"título":"Prueba"}' } },
      { type: "content_block_stop", index: 0 },
      { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 5 } },
      { type: "message_stop" },
    ];
    for (const e of eventos) res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
    res.end();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const dir = server.address();
    if (!dir || typeof dir === "string") throw Error("Sin puerto de prueba");
    const result = await consultarHarness({ puerto: dir.port, contexto: 8192, texto: "/help título", modo: "reparar", signal: AbortSignal.timeout(18000) });
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0]?.url).toBe("/v1/messages");
    expect(llamadas[0]?.tools ?? []).toEqual([]);
    expect(JSON.stringify(llamadas[0]?.messages)).toContain("/help título");
    expect(JSON.stringify(llamadas[0]?.system)).toContain("Corrige exclusivamente");
    expect(result).toBe('{"título":"Prueba"}');
  } finally { server.close(); }
}, 22000);

it("no repite respuestas válidas y sólo acepta una corrección que cumpla el esquema", async () => {
  const errores = erroresDeFormato(z.object({ escenas: z.array(z.string()) }), true);
  const bien = '{"escenas":["Intro"]}';
  const original = '{"escenas":"Intro"}';
  const corregir = vi.fn().mockResolvedValueOnce(bien).mockResolvedValueOnce("{}").mockResolvedValueOnce(null);
  expect(await revisarFormato(bien, errores, corregir)).toBe(bien);
  expect(corregir).not.toHaveBeenCalled();
  expect(await revisarFormato(original, errores, corregir)).toBe(bien);
  expect(await revisarFormato(original, errores, corregir)).toBe(original);
  expect(await revisarFormato(original, errores, corregir)).toBe(original);
  expect(corregir).toHaveBeenCalledTimes(3);
});

it.skipIf(!harnessDisponible() || process.env.GEEPER_PROBAR_DSH !== "1")("conserva el borrador en una sesión y revisa con el mismo motor", async () => {
  const { conHarness } = await import("@/servicios/deepseek-harness");
  const entradas: string[] = [];
  const texto = "Contexto ".repeat(300) + "\n\nPersona: Analiza y verifica las cifras";
  const salida = await conHarness(texto, { json: false }, AbortSignal.timeout(20000), 16384, async entrada => {
    entradas.push(entrada);
    return entradas.length === 1 ? "borrador local" : "respuesta revisada";
  });
  expect(entradas).toHaveLength(2);
  expect(entradas[1]).toContain("borrador local");
  expect(salida).toBe("respuesta revisada");
}, 25000);
