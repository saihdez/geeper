/**
 * El movimiento de cámara del ensayo llevado a la foto real con la que empieza una toma. Wan 2.2 I2V acepta un video
 * aproximado y una máscara («Time to Move», en Wan2GP): lo negro sigue al video en los primeros pasos y lo blanco queda
 * libre. El video es la foto movida según su profundidad (py/guia_camara.py): se copia la cámara, no las cajas del
 * ensayo. El sujeto va en blanco: su movimiento lo pone el modelo.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { PYTHON_CARAS } from "./caras";
import { MEDIA_APERTURA, posicion, type Ensayo, type Punto } from "./ensayo";
import { deV, ejes, punto, resta } from "./ensayo-dibujo";
import { correr, type Registro } from "./proceso";
import { estimarProfundidad } from "./profundidad";
import { quitarFondo } from "./quitar-fondo";
import { FFMPEG, RAIZ_REPO } from "./rutas";
import type { AjustesWan2gp } from "./wan2gp";

/** Dónde se ve algo en el cuadro, en medios lados cortos desde el centro (y hacia abajo), y su tamaño. */
type Visto = { x: number; y: number; t: number };
export interface PasoCamara {
  /** Lleva un punto visto desde la cámara del primer cuadro a la de éste: giro (por filas) y corrimiento. */
  giro: number[];
  corre: number[];
  sujeto: Visto;
  otros: Visto[];
}

/** El camino de la cámara en la toma `i`. Las distancias van en veces la que hay al sujeto en el primer cuadro. */
export function pasosCamara(e: Ensayo, i: number, cuadros: number): PasoCamara[] {
  const { recorrido, otros } = e.tomas[i]!;
  const inicio = ejes(e, i, 0);
  const base = [inicio.derecha, inicio.arriba, inicio.frente] as const;
  const centro = (r: Punto[], u: number, largo: number) => { const p = deV(posicion(r, u)); return [p[0], p[1] + largo * 0.35, p[2]] as const; };
  const unidad = Math.max(punto(resta(centro(recorrido, 0, e.maqueta.largo), inicio.o), inicio.frente), 1e-3);
  return Array.from({ length: cuadros }, (_, k) => {
    const u = k / Math.max(1, cuadros - 1);
    const c = ejes(e, i, u);
    const lados = [c.derecha, c.arriba, c.frente] as const;
    const ver = (r: Punto[], largo: number): Visto => {
      const d = resta(centro(r, u, largo), c.o);
      const z = Math.max(punto(d, c.frente), unidad * 0.05);
      const foco = 1 / Math.tan(MEDIA_APERTURA) / z;
      return { x: punto(d, c.derecha) * foco, y: -punto(d, c.arriba) * foco, t: largo * foco };
    };
    return {
      giro: lados.flatMap((l) => base.map((b) => punto(l, b))),
      corre: lados.map((l) => punto(l, resta(inicio.o, c.o)) / unidad),
      sujeto: ver(recorrido, e.maqueta.largo),
      otros: otros.map((r, j) => ver(r, e.maqueta.otros[j]!.largo)),
    };
  });
}

/** Cómo se le pasa a Wan 2.2 I2V: atado los dos primeros de ocho pasos, que es cuando se decide el movimiento. */
export const ajustesGuia = (g: { video: string; mascara: string }): AjustesWan2gp =>
  ({ video_prompt_type: "GVA", video_guide: g.video, video_mask: g.mascara, denoising_strength: 1, masking_strength: 0.25 });

const Hecha = z.object({ atado: z.number().min(0).max(1) });

/** Hace la guía de una toma en `dir`, sólo con el procesador. Si la foto no da para eso, falla y dice por qué. */
export async function crearGuia(foto: string, dir: string, pasos: PasoCamara[], fps: number, op: { log?: Registro; signal?: AbortSignal } = {}) {
  await fs.mkdir(dir, { recursive: true });
  const en = (n: string) => path.join(dir, n);
  const { relieve } = await estimarProfundidad(foto, en("profundidad.png"), op);
  if (relieve < 0.08) throw new Error("la foto no tiene profundidad que seguir");
  const { cubre } = await quitarFondo(foto, en("sujeto.png"), op);
  if (cubre < 0.002 || cubre > 0.8) throw new Error("no se distingue al sujeto del fondo");
  await fs.writeFile(en("pasos.json"), JSON.stringify({ fps, foco: 1 / Math.tan(MEDIA_APERTURA), pasos }));
  const [video, mascara] = [en("guia.mp4"), en("mascara.mp4")];
  const r = await correr(PYTHON_CARAS, ["-I", path.join(RAIZ_REPO, "py", "guia_camara.py"), FFMPEG, foto, en("profundidad.png"), en("sujeto.png"), en("pasos.json"), video, mascara], { signal: op.signal, timeout: 5 * 60_000, permitirFallo: true });
  if (r.codigo !== 0) throw new Error((r.stderr || r.stdout).trim().split("\n").pop()?.slice(0, 200) || "no se pudo mover la foto");
  const { atado } = Hecha.parse(JSON.parse(r.stdout.trim().split("\n").pop()!));
  if (atado < 0.1) throw new Error("la cámara se aleja demasiado de lo que muestra la foto");
  return { video, mascara, atado };
}
