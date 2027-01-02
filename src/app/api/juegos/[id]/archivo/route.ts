import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import { Readable } from "node:stream";
import { archivoDeJuego, leerJuego, zipJuego } from "@/servicios/juegos";
import { IdJuego } from "@/lib/juegos-texto";

export const dynamic = "force-dynamic";

const nombreSeguro = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "juego";

/** La portada, una partida grabada (`?que=grabacion&nombre=…`) o el juego entero en .zip (`?que=zip`). */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const u = new URL(req.url);
  const que = u.searchParams.get("que") ?? "portada";
  let id: string;
  try {
    id = IdJuego.parse((await ctx.params).id);
  } catch {
    return new Response("No existe", { status: 404 });
  }
  if (que === "zip") {
    try {
      const meta = await leerJuego(id);
      const zip = await zipJuego(id);
      return new Response(new Uint8Array(zip), {
        headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="${nombreSeguro(meta.titulo)}.zip"`, "content-length": String(zip.length) },
      });
    } catch {
      return new Response("El juego todavía no está armado", { status: 404 });
    }
  }
  const nombre = u.searchParams.get("nombre") ?? "";
  if (que === "grabacion" && !/^partida-[\w-]+\.mp4$/.test(nombre)) return new Response("No existe", { status: 404 });
  let abs: string;
  try {
    abs = await archivoDeJuego(id, que === "grabacion" ? `grabaciones/${nombre}` : "portada.png", "juego");
  } catch {
    return new Response("No existe", { status: 404 });
  }
  const st = await fs.stat(abs).catch(() => null);
  if (!st?.isFile()) return new Response("No existe", { status: 404 });
  const descarga = u.searchParams.get("descargar") === "1";
  const cab: Record<string, string> = {
    "content-type": que === "grabacion" ? "video/mp4" : "image/png",
    "accept-ranges": "bytes",
    "cache-control": "no-cache",
    "x-content-type-options": "nosniff",
    ...(descarga ? { "content-disposition": `attachment; filename="${nombre || "portada.png"}"` } : {}),
  };
  // Range: el reproductor pide trozos para poder adelantar la partida.
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (m && (m[1] || m[2])) {
    const ini = Math.max(0, m[1] ? Number(m[1]) : st.size - Number(m[2]));
    const fin = Math.min(st.size - 1, m[1] && m[2] ? Number(m[2]) : st.size - 1);
    if (ini > fin) return new Response(null, { status: 416, headers: { "content-range": `bytes */${st.size}` } });
    return new Response(Readable.toWeb(createReadStream(abs, { start: ini, end: fin })) as ReadableStream, {
      status: 206,
      headers: { ...cab, "content-range": `bytes ${ini}-${fin}/${st.size}`, "content-length": String(fin - ini + 1) },
    });
  }
  return new Response(Readable.toWeb(createReadStream(abs)) as ReadableStream, { headers: { ...cab, "content-length": String(st.size) } });
}
