import fs from "node:fs/promises";
import path from "node:path";
import { encolar } from "@/lib/cola";
import { crearJuegoConsola, dirSubidas, EXT_DISCO, MAX_DISCO } from "@/lib/consola";
import { json, manejar } from "@/lib/http";
import { borrarRecibidos, recibirMultipart } from "@/lib/multipart-flujo";

export const dynamic = "force-dynamic";

const DEMASIADO = "El archivo pasa de 9 GB: no parece la imagen de un disco de PS2";

/** Sube la imagen del disco (ISO o BIN, en flujo a disco) y encola «consola.abrir». */
export async function POST(req: Request) {
  return manejar(async () => {
    if (Number(req.headers.get("content-length") ?? 0) > MAX_DISCO + 1024 ** 2) throw new Error(DEMASIADO);
    await fs.mkdir(dirSubidas(), { recursive: true });
    const { archivos } = await recibirMultipart(req, {
      dir: dirSubidas(),
      archivo: (campo, nombre) => {
        if (campo !== "archivo") return null;
        if (!EXT_DISCO.has(path.extname(nombre).toLowerCase())) throw new Error("Elige la imagen de tu disco: un archivo .iso o .bin");
        return { tope: MAX_DISCO, mensaje: DEMASIADO };
      },
    });
    try {
      const a = archivos.find((x) => x.campo === "archivo");
      if (!a?.bytes) throw new Error("Falta el archivo del disco");
      const meta = await crearJuegoConsola(a.nombre, a.ruta);
      const t = await encolar(null, "consola.abrir", { juego: meta.id });
      return json({ juego: meta.id, trabajo: t.id }, 202);
    } finally {
      await borrarRecibidos(archivos);
    }
  });
}
