/**
 * «Versión liviana» de un modelo 3D (trabajo `modelo3d.liviano`, procesador): pocas caras, con el relieve, los
 * colores y las sombras del original guardados en imágenes (py/blender/liviano.py). Sirve para juegos, webs,
 * realidad aumentada y teléfonos. El original queda como estaba.
 */
import { copyFile, mkdtemp, rm } from "node:fs/promises";
import { cpus, tmpdir } from "node:os";
import path from "node:path";
import { z } from "zod";
import { CARAS_LIVIANO, NIVELES_LIVIANO } from "@/lib/foto3d-catalogo";
import { ES_TOKEN, guardarMedio, rutaArchivo, rutaMiniatura } from "./artcraft-motor/medios";
import { exigirModelo, guionBlender } from "./modelos3d";

export const PedidoLiviano = z.object({ modelo: z.string().regex(ES_TOKEN), nivel: z.enum(NIVELES_LIVIANO) });

export interface ContextoLiviano {
  log: (l: string) => void;
  signal?: AbortSignal;
  avanzar?: (etapa: string, avance: number) => void;
}

/** «PASO 0.4 Pasando el relieve…» → la etapa y cuánto va. */
export function leerPaso(linea: string): { etapa: string; avance: number } | null {
  const r = /^PASO ([\d.]+) (.+)$/.exec(linea.trim());
  return r ? { avance: Number(r[1]), etapa: r[2]! } : null;
}

export async function crearLiviano(ctx: ContextoLiviano, trabajo: string, payload: unknown, guion: typeof guionBlender = guionBlender): Promise<{ medios: string[] }> {
  const { modelo, nivel } = PedidoLiviano.parse((payload as { liviano?: unknown } | null)?.liviano);
  const original = await exigirModelo(modelo);
  const { caras, imagen } = CARAS_LIVIANO[nivel];
  const paso = await mkdtemp(path.join(tmpdir(), "geeper-liviano-"));
  try {
    const salida = path.join(paso, "liviano.glb");
    let motivo = "";
    const log = (l: string) => {
      const p = leerPaso(l);
      if (p) ctx.avanzar?.(p.etapa, p.avance);
      motivo = /^AVISO (.+)$/.exec(l.trim())?.[1] ?? motivo;
      ctx.log(l);
    };
    try {
      // La mitad de los núcleos: la computadora se puede seguir usando mientras tanto.
      await guion("liviano.py", [rutaArchivo(original), salida, String(caras), String(imagen)], { log, signal: ctx.signal, timeout: 30 * 60_000, hilos: Math.max(1, Math.floor(cpus().length / 2)) });
    } catch (e) {
      throw motivo ? new Error(motivo) : e;
    }
    const nombre = `${(original.nombre ?? "Modelo 3D").slice(0, 180)} (liviano)`;
    const m = await guardarMedio({ ruta: salida }, { origen: "generado", nombre, motor: original.motor, trabajo, categoria: original.categoria ?? "object", deModelo: modelo });
    await copyFile(rutaMiniatura(modelo), rutaMiniatura(m.token)).catch(() => {});
    return { medios: [m.token] };
  } finally {
    await rm(paso, { recursive: true, force: true });
  }
}
