/** Sirve el archivo de un medio del motor (con Range, para adelantar audio y video) o su miniatura. */
import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import { Readable } from "node:stream";
import { cabecerasValidador, rangoVigente, sinCambios } from "@/lib/etag";
import { rutaArchivo, rutaMiniatura, TIPOS_DE_MEDIO, type Medio } from "./medios";

export async function servirMedio(req: Request, m: Medio): Promise<Response> {
  const q = new URL(req.url).searchParams;
  let abs = rutaArchivo(m);
  let mime = TIPOS_DE_MEDIO[m.tipo]?.mime ?? "application/octet-stream";
  if (q.has("miniatura") && (m.clase === "image" || m.clase === "video")) {
    try {
      await fs.access(rutaMiniatura(m.token));
      abs = rutaMiniatura(m.token);
      mime = "image/jpeg";
    } catch {
      // Sin miniatura: la imagen entera (un video no tiene otra cosa que mostrar).
      if (m.clase === "video") return new Response("Sin miniatura", { status: 404 });
    }
  }
  let st;
  try {
    st = await fs.stat(abs);
  } catch {
    return new Response("No existe", { status: 404 });
  }
  const validador = cabecerasValidador(st);
  const cab: Record<string, string> = { "content-type": mime, "accept-ranges": "bytes", "cache-control": "no-cache", "x-content-type-options": "nosniff", ...validador };
  if (q.has("descargar")) {
    const nombre = (m.nombre ?? m.clase).replace(/\.[a-z0-9]{2,4}$/i, "").replace(/[^\p{L}\p{N} ._-]+/gu, "").trim().slice(0, 80) || m.clase;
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
