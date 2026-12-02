import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import { Readable } from "node:stream";
import { archivoConsola, IdConsola, leerMeta, zipCambios } from "@/lib/consola";

export const dynamic = "force-dynamic";

const nombreSeguro = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "juego";

/** Un PNG o WAV de una pieza (`?ruta=vista/t1.png`, `&descargar=1`) o tus cambios en .zip (`?que=zip`). */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const u = new URL(req.url);
  let id: string;
  try {
    id = IdConsola.parse((await ctx.params).id);
  } catch {
    return new Response("No existe", { status: 404 });
  }
  let abs: string;
  let nombre: string;
  let tipo: string;
  try {
    if (u.searchParams.get("que") === "zip") {
      const meta = await leerMeta(id);
      abs = await zipCambios(id);
      nombre = `${nombreSeguro(meta.nombre)}-mis-cambios.zip`;
      tipo = "application/zip";
    } else {
      const ruta = u.searchParams.get("ruta") ?? "";
      abs = archivoConsola(id, ruta);
      tipo = ruta.endsWith(".wav") ? "audio/wav" : "image/png";
      nombre = nombreSeguro(u.searchParams.get("nombre") ?? ruta.split("/").pop() ?? "pieza") + (ruta.endsWith(".wav") ? ".wav" : ".png");
      nombre = nombre.replace(/\.(png|wav)\.(png|wav)$/, ".$2");
    }
  } catch {
    return new Response("No existe", { status: 404 });
  }
  const st = await fs.stat(abs).catch(() => null);
  if (!st?.isFile()) return new Response("No existe", { status: 404 });
  const descarga = u.searchParams.get("descargar") === "1" || tipo === "application/zip";
  return new Response(Readable.toWeb(createReadStream(abs)) as ReadableStream, {
    headers: {
      "content-type": tipo,
      "content-length": String(st.size),
      "cache-control": "no-cache",
      "x-content-type-options": "nosniff",
      ...(descarga ? { "content-disposition": `attachment; filename="${nombre}"` } : {}),
    },
  });
}
