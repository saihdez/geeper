import fs from "node:fs/promises";
import { ffmpeg, probar } from "./media";

/**
 * El navegador graba sin anotar cuánto dura, y sin ese dato no se pueden buscar momentos ni saltar en el
 * video. Copia la grabación tal cual (sin volver a codificar) para que lo tenga. Si ya lo trae, no la toca.
 */
export async function anotarDuracion(ruta: string): Promise<void> {
  const info = await probar(ruta).catch(() => null);
  if (!info?.video || info.duracion > 0) return;
  const nueva = `${ruta}.lista.${/webm|vp8|vp9|av1/i.test(info.video.codec_name ?? "") ? "webm" : "mp4"}`;
  try {
    await ffmpeg(["-v", "error", "-i", ruta, "-map", "0:v:0", "-map", "0:a:0?", "-c", "copy", nueva]);
    await fs.rename(nueva, ruta);
  } catch (e) {
    await fs.rm(nueva, { force: true });
    throw new Error("La grabación llegó dañada: vuelve a grabar o súbela como MP4.", { cause: e });
  }
}
