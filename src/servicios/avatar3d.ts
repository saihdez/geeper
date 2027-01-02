/**
 * «Avatar en 3D» (trabajo `avatar.3d`): del retrato a un modelo 3D con esqueleto que saluda, camina, habla con las
 * manos, baila y celebra. Tres pasos: su foto de cuerpo entero con los brazos separados (Qwen Edit), la foto a 3D
 * (foto3d.ts) y el esqueleto con sus movimientos (py/blender/avatar_vivo.py, procesador).
 *
 * El GLB queda en la Biblioteca como cualquier modelo 3D, y el avatar guarda cuál es el suyo. Lo ya hecho de cada
 * pedido se anota en `avatares/<id>/3d/<pedido>.json`: al volver a intentar no se repite.
 */
import fs from "node:fs/promises";
import { cpus, tmpdir } from "node:os";
import path from "node:path";
import { randomInt } from "node:crypto";
import { z } from "zod";
import { ajustesEdicion, dirAvatar, leerAvatar, ponerModelo3d, rutaRetrato, type ContextoAvatar } from "@/lib/avatares";
import { MOVIMIENTOS_AVATAR } from "@/lib/avatar3d-catalogo";
import { generarImagenes, instalacionWan2gp } from "@/lib/wan2gp";
import type { ContextoWorkflow } from "@/lib/workflows";
import { guardarMedio, leerMedio, rutaArchivo, rutaMiniatura } from "./artcraft-motor/medios";
import { crearFoto3d } from "./foto3d";
import { leerPaso } from "./liviano3d";
import { exigirModelo, guionBlender } from "./modelos3d";

export const PedidoAvatar3d = z.object({ avatar: z.string().regex(/^[a-z0-9-]+$/), pedido: z.string().regex(/^[a-f0-9]{12}$/) });
const Hecho = z.object({ cuerpo: z.string().optional(), malla: z.string().optional() });
const Datos = z.object({ movimientos: z.array(z.enum(MOVIMIENTOS_AVATAR)).min(1), brazos: z.boolean(), piernas: z.boolean() });

/** De pie, entero, vestido y con los brazos y las piernas separados: así el esqueleto encuentra cada articulación. */
export const PROMPT_CUERPO =
  "Full body picture of exactly the same character from the image, same face, same hair and same art style, standing upright and seen straight from the front at waist height, " +
  "head to shoes entirely visible with empty space around. Relaxed A-pose: both arms straight and held 40 degrees away from the body, open hands, a clear gap between each arm and the torso, " +
  "legs straight and slightly apart with a clear gap between them. Fully dressed in fitted everyday clothes with trousers and shoes, no long skirt, coat or cape, hair behind the shoulders, holding nothing. " +
  "Neutral closed mouth. Plain light gray background, soft even light, no shadows, sharp focus, one single figure";

export interface PiezasAvatar3d {
  foto: (ctx: ContextoAvatar, retrato: string, dir: string) => Promise<string>;
  a3d: typeof crearFoto3d;
  guion: typeof guionBlender;
}

async function fotoDeCuerpo(ctx: ContextoAvatar, retrato: string, dir: string): Promise<string> {
  const [ruta] = await generarImagenes({ ...ctx, instalacion: instalacionWan2gp(), ajustes: ajustesEdicion(PROMPT_CUERPO, [retrato], randomInt(1_000_000_000)), dirCorrida: dir });
  if (!ruta) throw new Error("No salió su foto de cuerpo entero. Pulsa «Volver a intentar».");
  return ruta;
}

export async function crearAvatar3d(ctx: ContextoAvatar & Pick<ContextoWorkflow, "avanzar">, trabajo: string, payload: unknown, empezar: (etapa: string, avance: number, hasta?: number) => Promise<void>,
  piezas: PiezasAvatar3d = { foto: fotoDeCuerpo, a3d: crearFoto3d, guion: guionBlender }): Promise<{ avatar: string; medios: string[] }> {
  const { avatar: id, pedido } = PedidoAvatar3d.parse(payload);
  const avatar = await leerAvatar(id);
  const dir = path.join(dirAvatar(id), "3d");
  const rutaHecho = path.join(dir, `${pedido}.json`);
  await fs.mkdir(dir, { recursive: true });
  const hecho = Hecho.parse(JSON.parse(await fs.readFile(rutaHecho, "utf8").catch(() => "{}")));
  const anotar = (mas: z.infer<typeof Hecho>) => fs.writeFile(rutaHecho, JSON.stringify(Object.assign(hecho, mas)));
  const sigue = async (token?: string) => !!token && !!(await leerMedio(token));

  if (!(await sigue(hecho.malla))) {
    if (!(await sigue(hecho.cuerpo))) {
      await empezar("Dibujando su cuerpo entero", 0.02, 0.2);
      const ruta = await piezas.foto(ctx, rutaRetrato(id), path.join(dir, pedido));
      await anotar({ cuerpo: (await guardarMedio({ ruta }, { origen: "generado", nombre: avatar.nombre, trabajo, interno: true })).token });
    }
    await empezar("Pasando su cuerpo a 3D", 0.2, 0.85);
    const { medios } = await piezas.a3d(ctx, `${trabajo}-malla`, { foto3d: { modo: "objeto", imagen: hecho.cuerpo, detalle: "alto" } });
    await anotar({ malla: medios[0] });
  }

  await empezar("Poniéndole esqueleto y movimiento", 0.85, 0.98);
  const malla = await exigirModelo(hecho.malla!);
  const paso = await fs.mkdtemp(path.join(tmpdir(), "geeper-avatar3d-"));
  try {
    const salida = path.join(paso, "avatar.glb");
    let motivo = "";
    let datos: z.infer<typeof Datos> | undefined;
    const log = (l: string) => {
      const p = leerPaso(l);
      if (p) ctx.avanzar?.(p);
      motivo = /^AVISO (.+)$/.exec(l.trim())?.[1] ?? motivo;
      const d = /^DATOS (\{.+\})$/.exec(l.trim())?.[1];
      if (d) datos = Datos.parse(JSON.parse(d));
      ctx.log(l);
    };
    try {
      await piezas.guion("avatar_vivo.py", [rutaArchivo(malla), salida], { log, signal: ctx.signal, timeout: 20 * 60_000, hilos: Math.max(1, Math.floor(cpus().length / 2)) });
    } catch (e) {
      throw motivo ? new Error(motivo) : e;
    }
    if (!datos) throw new Error("No pude ponerle movimiento a este modelo. Pulsa «Volver a intentar».");
    const m = await guardarMedio({ ruta: salida }, { origen: "generado", nombre: `${avatar.nombre} (3D con movimiento)`.slice(0, 200), motor: malla.motor, trabajo, categoria: "character", deModelo: malla.token });
    await fs.copyFile(rutaMiniatura(malla.token), rutaMiniatura(m.token)).catch(() => {});
    await ponerModelo3d(id, { token: m.token, movimientos: datos.movimientos, fecha: new Date().toISOString() });
    return { avatar: id, medios: [m.token] };
  } finally {
    await fs.rm(paso, { recursive: true, force: true });
  }
}
