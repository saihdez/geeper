import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { db } from "@/lib/db";
import { manejar } from "@/lib/http";
import { muestraDeMusica } from "@/lib/mezcla";
import { versionDeProyecto } from "@/lib/render";
import { dirProyecto } from "@/lib/rutas";
import { SONIDOS_MUSICA } from "@/lib/sonido-musica";

export const dynamic = "force-dynamic";

/** Unos segundos de la música del video con un sonido puesto, para escucharlo antes de elegirlo. No guarda nada. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return manejar(async () => {
    const { id } = await ctx.params;
    const sonido = z.enum(SONIDOS_MUSICA).optional().parse(new URL(req.url).searchParams.get("sonido") ?? undefined);
    const fila = await db.proyecto.findUniqueOrThrow({ where: { id } });
    const { p } = await versionDeProyecto(id);
    const m = p.pistas.find((x) => x.id === "musica")?.clips[0];
    if (!m) throw new Error("Este video no tiene música.");
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "geeper-muestra-"));
    try {
      const salida = path.join(tmp, "muestra.mp3");
      await muestraDeMusica(path.join(dirProyecto(fila.slug), p.assets[m.asset]!.ruta), m.rango.inicio, sonido, salida);
      const datos = await fs.readFile(salida);
      return new Response(new Uint8Array(datos), { headers: { "content-type": "audio/mpeg", "content-length": String(datos.length), "cache-control": "private, max-age=3600" } });
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
  });
}
