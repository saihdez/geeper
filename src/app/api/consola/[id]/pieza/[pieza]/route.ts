import fs from "node:fs/promises";
import path from "node:path";
import { carpetaConsola, EXT_AUDIO, EXT_IMAGEN, IdConsola, IdPieza, leerMeta, MAX_REEMPLAZO, ponerPieza, quitarPieza } from "@/lib/consola";
import { json, manejar } from "@/lib/http";
import { borrarRecibidos, recibirMultipart } from "@/lib/multipart-flujo";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; pieza: string }> };

async function ids(ctx: Ctx) {
  const p = await ctx.params;
  const id = IdConsola.parse(p.id);
  const pieza = IdPieza.parse(p.pieza);
  const meta = await leerMeta(id);
  if (meta.estado !== "listo") throw new Error("El juego todavía se está abriendo");
  return { id, pieza };
}

/** Tu versión de una textura (imagen) o de un sonido (audio): Geeper la ajusta y la pone en el juego. */
export async function POST(req: Request, ctx: Ctx) {
  return manejar(async () => {
    const { id, pieza } = await ids(ctx);
    const textura = pieza.startsWith("t");
    const permitidas = textura ? EXT_IMAGEN : EXT_AUDIO;
    const dir = path.join(carpetaConsola(id), "subidas");
    await fs.mkdir(dir, { recursive: true });
    const { archivos } = await recibirMultipart(req, {
      dir,
      archivo: (campo, nombre) => {
        if (campo !== "archivo") return null;
        if (!permitidas.has(path.extname(nombre).toLowerCase())) throw new Error(textura ? "Elige una imagen (PNG o JPG)" : "Elige un audio (WAV o MP3)");
        return { tope: MAX_REEMPLAZO, mensaje: "El archivo pasa de 200 MB" };
      },
    });
    try {
      const a = archivos.find((x) => x.campo === "archivo");
      if (!a?.bytes) throw new Error("Falta el archivo");
      const vista = await ponerPieza(id, pieza, a.ruta);
      return json({ ok: true, vista });
    } finally {
      await borrarRecibidos(archivos);
    }
  });
}

/** Vuelve la pieza a la original. */
export async function DELETE(_req: Request, ctx: Ctx) {
  return manejar(async () => {
    const { id, pieza } = await ids(ctx);
    await quitarPieza(id, pieza);
    return json({ ok: true });
  });
}
