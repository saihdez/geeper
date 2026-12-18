import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { z } from "zod";

const contenido = z.union([z.string(), z.array(z.object({ type: z.literal("text"), text: z.string() }))
  .transform(partes => partes.map(p => p.text).join("\n"))]);
const Mensajes = z.object({
  system: contenido.optional(), tools: z.array(z.never()).optional(),
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: contenido })).min(1),
});
export type ConsultarLocal = (prompt: string, signal: AbortSignal) => Promise<string>;

/** Convierte Messages del SDK en texto para el motor que ya está cargado. Nunca acepta URLs ni herramientas. */
export async function puenteHarness(consultar: ConsultarLocal, signal: AbortSignal, maximo: number) {
  const clave = randomBytes(32).toString("hex");
  const fin = new AbortController();
  const cancelar = AbortSignal.any([fin.signal, signal]);
  let restantes = maximo;
  let enCurso: Promise<string> | undefined;
  const servidor = createServer(async (req, res) => {
    const autorizado = req.headers["x-api-key"] === clave || req.headers.authorization === "Bearer " + clave;
    if (!autorizado || req.method !== "POST" || req.url !== "/v1/messages") return void res.writeHead(403).end();
    if (restantes <= 0 || enCurso || cancelar.aborted) return void res.writeHead(409).end();
    restantes--;
    try {
      let cuerpo = "";
      req.setEncoding("utf8");
      for await (const trozo of req) {
        cuerpo += trozo;
        if (cuerpo.length > 1_000_000) throw Error();
      }
      const { system, messages } = Mensajes.parse(JSON.parse(cuerpo));
      const prompt = [system, ...messages.map(m => m.role === "assistant" ? "Borrador previo:\n" + m.content : m.content)].filter(Boolean).join("\n\n");
      cancelar.throwIfAborted();
      enCurso = consultar(prompt, cancelar);
      const text = await enCurso;
      if (!text.trim()) throw Error();
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
      const evento = (type: string, datos: object = {}) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...datos })}\n\n`);
      evento("message_start", { message: { id: "msg_" + randomBytes(8).toString("hex"), type: "message", role: "assistant", model: "local", content: [], usage: { input_tokens: Math.ceil(prompt.length / 3), output_tokens: 0 } } });
      evento("content_block_start", { index: 0, content_block: { type: "text", text: "" } });
      evento("content_block_delta", { index: 0, delta: { type: "text_delta", text } });
      evento("content_block_stop", { index: 0 });
      evento("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: Math.ceil(text.length / 3) } });
      evento("message_stop");
      res.end();
    } catch { res.writeHead(400).end(); }
    finally { enCurso = undefined; }
  });
  servidor.listen(0, "127.0.0.1");
  await once(servidor, "listening");
  const dir = servidor.address();
  if (!dir || typeof dir === "string") throw Error("Falta el puerto local");
  return {
    puerto: dir.port, clave,
    cerrar: async () => {
      fin.abort();
      servidor.close();
      servidor.closeAllConnections();
      await enCurso?.catch(() => {});
    },
  };
}
