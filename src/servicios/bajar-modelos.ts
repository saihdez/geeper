/**
 * Bajar de una vez los pesos de todos los modelos de Wan2GP que Geeper puede usar, sin la tarjeta de video
 * (py/wan2gp_bajar.py corre la misma descarga que wgp.py y se detiene antes de cargar nada). Así, la
 * primera vez que se elige un modelo no hay que esperar decenas de GB.
 *
 * Corre en su propia fila de la cola («descargas»): tarda horas y no debe frenar la voz ni los videos.
 * Un modelo por proceso: el avance se ve modelo a modelo, y si uno falla siguen los demás. Lo que ya está
 * bajado se salta; si se corta, al volver a pedirlo sigue con lo que falta.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import { MODELO_RETOQUE } from "@/lib/avatares";
import { MODELOS_IMAGEN } from "@/lib/modelos-imagen";
import { MODELO_HABLAR, MODELO_HABLAR_NATURAL, MODELO_HABLAR_VIDU } from "@/lib/presentador";
import type { Contexto } from "@/lib/pasos";
import { correr } from "@/lib/proceso";
import { MODELO_CAMARA, MODELO_EDITAR, MODELO_PERSONA } from "./rehacer";
import { RAIZ_REPO } from "@/lib/rutas";
import { MOTORES_ESTUDIO } from "@/lib/voces-estudio";
import { cabeEnRam, estadoModelos, faltaEnInstalacion, instalacionWan2gp, MODELOS_PLANO, type InstalacionWan2gp } from "@/lib/wan2gp";

export type GrupoModelos = "imagenes" | "voces" | "video" | "presentador" | "musica";

export const NOMBRE_GRUPO: Record<GrupoModelos, string> = {
  imagenes: "Imágenes",
  voces: "Voces",
  video: "Animar escenas",
  presentador: "Avatar que habla",
  musica: "Música",
};

export interface ModeloParaBajar {
  id: string;
  modelType: string;
  nombre: string;
  grupo: GrupoModelos;
  /** LoRAs que usa al generar (se bajan aparte de los pesos). */
  loras?: string[];
}

const loraDe = (extra: Record<string, unknown>) => (Array.isArray(extra.activated_loras) ? extra.activated_loras.map(String) : undefined);

/** Todo lo que Geeper sabe usar, sin repetir (función pura). */
export function modelosParaBajar(): ModeloParaBajar[] {
  const lista: ModeloParaBajar[] = [
    { id: "z_image", modelType: "z_image", nombre: "Z-Image Turbo", grupo: "imagenes" },
    { id: MODELO_RETOQUE, modelType: MODELO_RETOQUE, nombre: "Qwen Image Edit", grupo: "imagenes" },
    ...MODELOS_IMAGEN.filter((m) => !m.nube).map((m) => ({ id: m.modelType, modelType: m.modelType, nombre: m.nombre, grupo: "imagenes" as const, loras: loraDe(m.extra) })),
    ...Object.values(MOTORES_ESTUDIO).map((m) => ({ id: m.modelType, modelType: m.modelType, nombre: m.nombre, grupo: "voces" as const })),
    // Los que no caben en la memoria de este equipo (Magi 2) no se bajan: serían decenas de GB sin uso.
    ...MODELOS_PLANO.filter((m) => cabeEnRam(m) && !m.nube).map((m) => ({ id: m.modelType, modelType: m.modelType, nombre: m.nombre, grupo: "video" as const })),
    { id: MODELO_PERSONA, modelType: MODELO_PERSONA, nombre: "Cambiar la persona", grupo: "video" },
    { id: MODELO_CAMARA, modelType: MODELO_CAMARA, nombre: "Mover la cámara", grupo: "video" },
    { id: MODELO_EDITAR, modelType: MODELO_EDITAR, nombre: "Cambiar con palabras (Vidu S3 Editing)", grupo: "video" },
    { id: MODELO_HABLAR, modelType: MODELO_HABLAR, nombre: "InfiniteTalk", grupo: "presentador" },
    { id: MODELO_HABLAR_NATURAL, modelType: MODELO_HABLAR_NATURAL, nombre: "LongCat Avatar", grupo: "presentador" },
    { id: MODELO_HABLAR_VIDU, modelType: MODELO_HABLAR_VIDU, nombre: "Vidu S3 Avatar", grupo: "presentador" },
    { id: "ace_step_v1_5", modelType: "ace_step_v1_5", nombre: "ACE-Step", grupo: "musica" },
  ];
  const vistos = new Set<string>();
  return lista.filter((m) => !vistos.has(m.modelType) && vistos.add(m.modelType));
}

export interface EstadoBajada { id: string; nombre: string; grupo: GrupoModelos; listo: boolean }

/**
 * Qué está bajado (mira si existe el archivo de pesos en ckpts/; sin red ni GPU). Los modelos cuya definición
 * no nombra archivos (los baja su propio código) quedan «no listo»: bajarlos de nuevo sólo revisa, sin bajar.
 */
export function estadoBajadas(i: InstalacionWan2gp = instalacionWan2gp()): EstadoBajada[] {
  const modelos = modelosParaBajar();
  const e = estadoModelos(i, modelos);
  return modelos.filter((m) => e[m.id] !== "no-existe").map((m) => ({ id: m.id, nombre: m.nombre, grupo: m.grupo, listo: e[m.id] === "listo" }));
}

/** Lee la línea final del script: «BAJADO x» o «FALLO x: motivo» (función pura). */
export function leerResultadoBajada(salida: string): { ok: boolean; motivo?: string } {
  const lineas = salida.split("\n").map((l) => l.trim()).filter((l) => /^(BAJADO|FALLO) /.test(l));
  const fallo = lineas.find((l) => l.startsWith("FALLO "));
  if (fallo) return { ok: false, motivo: fallo.replace(/^FALLO (?:lora )?\S+?:\s+/, "") };
  return lineas.length ? { ok: true } : { ok: false, motivo: "el script no dijo nada" };
}

export interface ResumenBajada { bajados: string[]; fallidos: { nombre: string; motivo: string }[]; yaEstaban: number }

/** Baja los modelos pedidos (por defecto, todos los que faltan). */
export async function bajarModelos(ctx: Contexto & { signal?: AbortSignal; avance?: (hechos: number, total: number, nombre: string) => Promise<void> }, ids?: readonly string[]): Promise<ResumenBajada> {
  const i = instalacionWan2gp();
  const falta = faltaEnInstalacion(i);
  if (falta) throw new Error(falta);
  const estado = new Map(estadoBajadas(i).map((e) => [e.id, e.listo]));
  const pedidos = modelosParaBajar().filter((m) => estado.has(m.id) && (!ids || ids.includes(m.id)));
  // Las LoRAs se revisan siempre (estadoModelos sólo mira los pesos).
  const aBajar = pedidos.filter((m) => !estado.get(m.id) || m.loras?.length);
  const script = path.join(RAIZ_REPO, "py", "wan2gp_bajar.py");
  if (!existsSync(script)) throw new Error(`Falta ${script}`);
  const r: ResumenBajada = { bajados: [], fallidos: [], yaEstaban: pedidos.length - aBajar.length };
  for (const [n, m] of aBajar.entries()) {
    if (ctx.signal?.aborted) break;
    await ctx.avance?.(n, aBajar.length, m.nombre);
    ctx.log(`Bajando ${m.nombre} (${m.modelType})…`);
    const args = [script, m.modelType, ...(m.loras ?? []).flatMap((u) => ["--lora", `${m.modelType}=${u}`])];
    const res = await correr(i.python, args, { cwd: i.dir, log: ctx.log, signal: ctx.signal, permitirFallo: true, env: { PYTHONUNBUFFERED: "1", PYTHONUTF8: "1" } });
    const v = leerResultadoBajada(res.stdout);
    if (v.ok) r.bajados.push(m.nombre);
    else r.fallidos.push({ nombre: m.nombre, motivo: v.motivo ?? `código ${res.codigo}` });
  }
  await ctx.avance?.(aBajar.length, aBajar.length, "");
  return r;
}
