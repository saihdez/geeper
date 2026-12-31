/**
 * El generador de videos de Geeper donde no está MoneyPrinterTurbo (la Mac): escribe el guion, lo dice y dibuja una imagen
 * por escena, todo en esta computadora. Deja la misma carpeta que deja MPT (`<proyecto>/mpt/<id>/`: script.json, audio.mp3 y
 * las imágenes), así el resto del camino (importador.ts, subtítulos, música y render) es uno solo.
 * Cada pieza terminada queda en el disco: al relanzar se retoma, no se repite.
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { escribirAtomico } from "@/lib/archivos";
import { claveVoz } from "@/lib/ediciones";
import type { Formato } from "@/lib/esquema";
import { tomarGpu } from "@/lib/gpu";
import { dibujarLocal, imagenLocalLista, imagenLocalPosible, prepararImagenLocal } from "@/lib/imagen-local";
import { LICENCIAS } from "@/lib/licencias";
import { probar } from "@/lib/media";
import type { ContextoNegocio } from "@/lib/memoria";
import type { Contexto } from "@/lib/pasos";
import type { DatosPlantilla } from "@/lib/plantillas";
import { correr } from "@/lib/proceso";
import { FFMPEG, MPT_DIR, PYTHON_VOZ } from "@/lib/rutas";
import { sintetizarLatina } from "@/lib/voz-latina";
import { MODELO_GANCHOS } from "./ganchos";
import { escribirGuion } from "./guion";
import { pedirJson } from "./llm-local";

export const MODELO_PROPIO = "z-image-turbo";
/** Un video largo repite imágenes antes que tardar una tarde entera. */
const MAX_IMAGENES = 14;

/** Donde está el generador del estudio (la PC del dueño), manda ése aunque esté apagado. */
export const hayGeneradorPropio = (): boolean => !existsSync(MPT_DIR) && imagenLocalPosible() && existsSync(PYTHON_VOZ);
export const generadorPropioListo = (): boolean => imagenLocalLista();

/** Una imagen por cada tramo del video (función pura). */
export const cuantasImagenes = (segundos: number, cada: number): number => Math.max(3, Math.min(MAX_IMAGENES, Math.ceil(segundos / Math.max(2, cada))));

export function promptImagenes(guion: string, tema: string, n: number): string {
  return [
    `Vas a ilustrar un video corto con exactamente ${n} imágenes. Reparte el guion en ${n} partes seguidas y describe la imagen de cada parte.`,
    `Tema: ${tema}`,
    `Guion: ${guion}`,
    "Cada descripción va en inglés, de 25 a 45 palabras: quién o qué se ve, qué hace, dónde, la luz y el encuadre. Algo concreto que se pueda fotografiar, no una idea abstracta.",
    "Varía el encuadre (primer plano, plano medio, plano general). Si una persona u objeto se repite, descríbelo igual cada vez: cada imagen se dibuja por separado.",
    "Sin letras, carteles, logotipos, pantallas con texto, personas famosas ni personajes de marcas.",
    'Responde en JSON: {"imagenes": ["...", "..."]}',
  ].join("\n");
}

export interface PedidoPropio {
  /** Carpeta y número de la tarea: el mismo al relanzar. */
  id: string;
  tema: string;
  formato: Formato;
  mpt: DatosPlantilla["mpt"];
  guion?: string;
  negocio?: ContextoNegocio | null;
}
export interface ContextoPropio extends Contexto {
  signal: AbortSignal;
  etapa: (texto: string, avance: number) => Promise<void>;
}

const Avanzado = z.object({ guion: z.string().optional(), imagenes: z.array(z.string()).optional() });

export async function generarMateriales(ctx: ContextoPropio, d: PedidoPropio): Promise<void> {
  const dir = path.join(ctx.dir, "mpt", d.id);
  await fs.mkdir(dir, { recursive: true });
  const nota = path.join(dir, "avance.json");
  const va = Avanzado.catch({}).parse(await fs.readFile(nota, "utf8").then((t) => JSON.parse(t) as unknown).catch(() => ({})));
  const guardar = () => escribirAtomico(nota, JSON.stringify(va));
  const llm = { signal: ctx.signal, avisar: ctx.log };

  if (!imagenLocalLista()) {
    let dicho = -1;
    await prepararImagenLocal((f) => {
      const pct = Math.floor(f * 100);
      if (pct === dicho) return;
      dicho = pct;
      void ctx.etapa(`Bajando lo que hace falta, sólo esta primera vez (${pct} % de 6,7 GB)`, 0.01 + f * 0.09).catch(() => undefined);
    }, ctx.signal);
  }

  if (!va.guion) {
    va.guion = d.guion?.trim();
    if (!va.guion) {
      await ctx.etapa("Escribiendo el guion", 0.1);
      // Lo guardado del negocio no sale de esta computadora.
      const r = await escribirGuion(d.tema, d.mpt, { ...llm, ...(d.negocio ? {} : { nube: "rapido" as const }) }, d.negocio);
      va.guion = r.guion;
      ctx.log(`Guion escrito con ${r.modelo}`);
    }
    await guardar();
  }

  const audio = path.join(dir, "audio.mp3");
  if (!existsSync(audio)) {
    await ctx.etapa("Grabando la voz", 0.15);
    const wav = path.join(dir, "voz.wav");
    await sintetizarLatina(va.guion, claveVoz(d.mpt.voice_name), d.mpt.voice_rate, wav, ctx.log, 1);
    await correr(FFMPEG, ["-v", "error", "-y", "-i", wav, "-b:a", "192k", "-f", "mp3", `${audio}.tmp`]);
    await fs.rename(`${audio}.tmp`, audio);
    await fs.rm(wav, { force: true });
  }

  if (!va.imagenes?.length) {
    await ctx.etapa("Pensando las imágenes", 0.18);
    const n = cuantasImagenes((await probar(audio)).duracion, d.mpt.video_clip_duration);
    const Imagenes = z.object({ imagenes: z.array(z.string().trim().min(15)).min(Math.ceil(n * 0.6)) });
    const r = await pedirJson(MODELO_GANCHOS, promptImagenes(va.guion, d.tema, n), Imagenes, {
      tarea: "imágenes del video", eleccion: "guion", esperarGpu: true, temperatura: 0.6, ...(d.negocio ? {} : { nube: "rapido" as const }), ...llm,
    });
    va.imagenes = r.datos.imagenes.slice(0, n);
    await guardar();
  }

  const imagenes = va.imagenes;
  const archivo = (i: number) => `imagen-${String(i + 1).padStart(2, "0")}.png`;
  // La misma semilla al retomar; otra en cada video.
  const semilla = (i: number) => createHash("sha256").update(`${d.id}:${i}`).digest().readUInt32BE(0) % 2_000_000_000;
  if (imagenes.some((_, i) => !existsSync(path.join(dir, archivo(i))))) {
    const candado = await tomarGpu("un video nuevo", {
      esperar: true, signal: ctx.signal,
      alEsperar: () => void ctx.etapa("Esperando su turno: la gráfica está ocupada con otra creación", 0.2).catch(() => undefined),
    });
    try {
      let ms = 0;
      let hechas = 0;
      for (const [i, prompt] of imagenes.entries()) {
        const salida = path.join(dir, archivo(i));
        if (existsSync(salida)) continue;
        const quedan = hechas ? `, quedan unos ${Math.max(1, Math.round(((ms / hechas) * (imagenes.length - i)) / 60_000))} min` : "";
        await ctx.etapa(`Dibujando la imagen ${i + 1} de ${imagenes.length}${quedan}`, 0.2 + (i / imagenes.length) * 0.78);
        const t0 = Date.now();
        await dibujarLocal({ prompt, formato: d.formato, semilla: semilla(i), salida, signal: ctx.signal });
        ms += Date.now() - t0;
        hechas++;
        ctx.log(`Imagen ${i + 1} de ${imagenes.length} en ${Math.round((Date.now() - t0) / 1000)} s: ${prompt}`);
      }
    } finally {
      candado?.liberar();
    }
  }

  // Va al final: con script.json y la voz, el importador da la tarea por completa.
  await escribirAtomico(path.join(dir, "script.json"), JSON.stringify({
    propio: true,
    script: va.guion,
    search_terms: imagenes,
    params: { voice_name: d.mpt.voice_name, voice_rate: d.mpt.voice_rate, video_clip_duration: d.mpt.video_clip_duration },
    material_sources: imagenes.map((p, i) => ({ provider: "geeper", local_file: archivo(i), search_term: p, licencia: LICENCIAS["z-image-turbo-local"], semilla: semilla(i) })),
  }, null, 2));
}
