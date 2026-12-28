import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { zipSync } from "fflate";
import { binBlender, entornoBlender } from "@/lib/blender";
import type { PlanEnsayado } from "@/lib/accion";
import { SEGUNDOS_TOMA } from "@/lib/cine";
import { camaraEn, MEDIA_APERTURA, posicion } from "@/lib/ensayo";
import type { Formato } from "@/lib/esquema";
import { correr } from "@/lib/proceso";
import { FFMPEG, RAIZ_REPO } from "@/lib/rutas";

export function movimientoBlender(plan: PlanEnsayado, formato: Formato) {
  const tamano = { "16:9": [640,360], "9:16": [360,640], "1:1": [480,480] }[formato];
  const cuadros = plan.tomas.flatMap((t,i) => {
    const length = (t.segundos ?? SEGUNDOS_TOMA) * 24;
    return Array.from({ length }, (_,n) => {
      const u = n / length;
      return { ...camaraEn(plan,i,u), toma: n === 0 ? i + 1 : undefined,
        actores: [t.recorrido, ...t.otros].map(r => posicion(r,u)) };
    });
  });
  return { tamano, lente: 18 / Math.tan(MEDIA_APERTURA), maqueta: plan.maqueta, cuadros };
}

export async function exportarEnsayo(plan: PlanEnsayado, formato: Formato, signal?: AbortSignal) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "geeper-ensayo-"));
  try {
    const datos = movimientoBlender(plan, formato);
    await fs.writeFile(path.join(dir,"movimiento.json"), JSON.stringify(datos));
    await correr(binBlender(), ["-b","--factory-startup","--disable-autoexec","-t","4","--python-exit-code","1","-P",path.join(RAIZ_REPO,"py/blender/ensayo.py"),"--",dir],
      { env: entornoBlender(), signal, timeout: 600_000 });
    await correr(FFMPEG, ["-v","error","-framerate","24","-start_number","1","-i",path.join(dir,"previa","%04d.png"),"-c:v","libx264","-pix_fmt","yuv420p","-crf","17",path.join(dir,"ensayo.mp4")], { signal, timeout: 120_000 });
    return zipSync({
      "ensayo.blend": await fs.readFile(path.join(dir,"ensayo.blend")),
      "ensayo.mp4": await fs.readFile(path.join(dir,"ensayo.mp4")),
      "plan.json": Buffer.from(JSON.stringify({ formato, plan }, null, 2)),
    }, { level: 1 });
  } finally {
    await fs.rm(dir,{ recursive: true, force: true });
  }
}
