import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import { Readable } from "node:stream";
import { ES_TOKEN, leerMedio, quitarMedio, rutaArchivo } from "@/lib/artcraft-motor/medios";
import { cabecerasValidador, rangoVigente, sinCambios } from "@/lib/etag";
import { json, manejar } from "@/lib/http";

export const dynamic = "force-dynamic";

const MIME: Record<string, string> = { wav: "audio/wav", mp3: "audio/mpeg" };

/** Sirve un audio de la biblioteca (con Range, para poder adelantar). Sólo audios, sólo por su token. */
export async function GET(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  if (!ES_TOKEN.test(token)) return new Response("No existe", { status: 404 });
  const m = await leerMedio(token);
  if (!m || m.clase !== "audio") return new Response("No existe", { status: 404 });
  const abs = rutaArchivo(m);
  let st;
  try {
    st = await fs.stat(abs);
  } catch {
    return new Response("No existe", { status: 404 });
  }
  const validador = cabecerasValidador(st);
  const cab: Record<string, string> = { "content-type": MIME[m.tipo] ?? "application/octet-stream", "accept-ranges": "bytes", "cache-control": "no-cache", ...validador };
  if (new URL(req.url).searchParams.has("descargar")) {
    const nombre = (m.nombre ?? "audio").replace(/[^\p{L}\p{N} ._-]+/gu, "").trim().slice(0, 80) || "audio";
    cab["content-disposition"] = `attachment; filename*=UTF-8''${encodeURIComponent(`${nombre}.${m.tipo}`)}`;
  }
  if (sinCambios(req, st)) return new Response(null, { status: 304, headers: { ...validador, "cache-control": "no-cache" } });
  const rango = rangoVigente(req, st) ? req.headers.get("range") : null;
  const r = rango ? /^bytes=(\d*)-(\d*)$/.exec(rango) : null;
  if (r && (r[1] || r[2])) {
    const ini = Math.max(0, r[1] ? Number(r[1]) : st.size - Number(r[2]));
    const fin = Math.min(st.size - 1, r[1] && r[2] ? Number(r[2]) : st.size - 1);
    if (ini > fin) return new Response(null, { status: 416, headers: { "content-range": `bytes */${st.size}` } });
    const flujo = Readable.toWeb(createReadStream(abs, { start: ini, end: fin })) as ReadableStream;
    return new Response(flujo, { status: 206, headers: { ...cab, "content-range": `bytes ${ini}-${fin}/${st.size}`, "content-length": String(fin - ini + 1) } });
  }
  return new Response(Readable.toWeb(createReadStream(abs)) as ReadableStream, { headers: { ...cab, "content-length": String(st.size) } });
}

/** Lo quita de la lista (y de la biblioteca de ArtCraft); el archivo queda, como al quitarlo desde ArtCraft. */
export async function DELETE(_req: Request, ctx: { params: Promise<{ token: string }> }) {
  return manejar(async () => {
    const { token } = await ctx.params;
    if (!ES_TOKEN.test(token)) throw new Error("Ese audio no existe.");
    const m = await leerMedio(token);
    if (!m || m.clase !== "audio") throw new Error("Ese audio no existe.");
    await quitarMedio(token);
    return json({ ok: true });
  });
}
