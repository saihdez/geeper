import { randomBytes } from "node:crypto";
import { createWriteStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { exigirEspacio } from "@/lib/espacio";
import { json, manejar } from "@/lib/http";
import { dirGrabaciones, guardarGrabacion, leerJuego } from "@/servicios/juegos";
import { IdJuego } from "@/lib/juegos-texto";

export const dynamic = "force-dynamic";

const MAX = 4 * 1024 ** 3;

/** Recibe una partida grabada en el navegador (WebM tal cual, en flujo) y la deja en MP4. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const id = IdJuego.parse((await ctx.params).id);
    await leerJuego(id);
    const largo = Number(req.headers.get("content-length") ?? 0);
    if (largo > MAX) throw new Error("La grabación pasa de 4 GB: graba partidas más cortas.");
    if (!req.body) throw new Error("No llegó la grabación");
    const dir = dirGrabaciones(id);
    await fs.mkdir(dir, { recursive: true });
    if (largo > 0) await exigirEspacio(dir, largo * 2, "guardar esta partida");
    const tmp = path.join(dir, `.subiendo-${randomBytes(4).toString("hex")}.webm`);
    try {
      let total = 0;
      const entrada = Readable.fromWeb(req.body as import("node:stream/web").ReadableStream);
      entrada.on("data", (b: Buffer) => {
        total += b.length;
        if (total > MAX) entrada.destroy(new Error("La grabación pasa de 4 GB: graba partidas más cortas."));
      });
      await pipeline(entrada, createWriteStream(tmp));
      return json({ nombre: await guardarGrabacion(id, tmp) }, 201);
    } finally {
      await fs.rm(tmp, { force: true });
    }
  });
}
