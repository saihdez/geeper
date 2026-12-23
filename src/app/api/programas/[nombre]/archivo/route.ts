import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { archivoDePrograma } from "@/servicios/programas";
import { NombrePrograma } from "@/lib/programas-texto";

export const dynamic = "force-dynamic";

/** Descarga un archivo que creó un programa (sólo de su carpeta en los datos de Geeper). */
export async function GET(req: Request, ctx: { params: Promise<{ nombre: string }> }) {
  let abs: string;
  try {
    abs = await archivoDePrograma(NombrePrograma.parse((await ctx.params).nombre), new URL(req.url).searchParams.get("ruta") ?? "");
  } catch {
    return new Response("Ruta inválida", { status: 400 });
  }
  const st = await fs.stat(abs).catch(() => null);
  if (!st?.isFile()) return new Response("No existe", { status: 404 });
  const nombre = path.basename(abs).replace(/["\\\r\n]/g, "_");
  return new Response(Readable.toWeb(createReadStream(abs)) as ReadableStream, {
    headers: {
      "content-type": "application/octet-stream",
      "content-length": String(st.size),
      "content-disposition": `attachment; filename="${nombre}"; filename*=UTF-8''${encodeURIComponent(path.basename(abs))}`,
      "x-content-type-options": "nosniff",
    },
  });
}
