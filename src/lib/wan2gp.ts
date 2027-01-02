/**
 * Planos generativos con Wan2GP (BRECHAS.md G4): imagen de una escena → video corto, en esta PC.
 *
 * Wan2GP (github.com/deepbeepmeep/Wan2GP) lo instala la persona aparte; Geeper sólo corre su modo sin
 * interfaz, `wgp.py --process ajustes.json --output-dir <carpeta>`, como proceso aparte. Su licencia
 * (WanGP Community License 2.0) permite usarlo gratis, también en una empresa, y vender lo generado
 * (citando a WanGP); no permite venderlo, embeberlo en un producto pago ni ofrecerlo como servicio. Por
 * eso no viaja en el instalador de Geeper. Los pesos tienen su propia licencia (ver MODELOS_PLANO).
 *
 * Portado de Open-Generative-AI (MIT, commit 7858e08, electron/lib/wan2gp{Local,Catalog,Output}.js):
 * lectura del avance y del archivo guardado, detección de fallos, estado de los pesos en `ckpts/` y el
 * modo de prueba (`--dry-run`). Cambios: formatos y licencias de Geeper, cuadros según los fps de cada
 * modelo, `image_prompt_type: "S"` (sin eso wgp.py descarta la imagen de inicio) y la GPU por
 * `gpu-solo` (o el candado de gpu.ts donde no existe).
 */
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { argsAtencionWan2gp, atencionInstalada, elegirAtencion } from "./atencion";
import { exigirEspacio, type OpcionesEspacio } from "./espacio";
import type { Formato } from "./esquema";
import { nombreDueno, tomarGpu } from "./gpu";
import { comandoGpuSolo } from "./gpu-solo";
import { LICENCIAS } from "./licencias";
import { aplicarParchesWan2gp } from "./parches-wan2gp";
import { pausarParaWan, reanudarLuego } from "./liberar-mpt";
import { matarArbol, patronComando } from "./proceso";
import { anotarProceso } from "./procesos-largos";
import { GPU_LOCK_FILE, GPU_SOLO_BIN, WAN2GP_DIR, WAN2GP_PYTHON } from "./rutas";
import { SEPARADOR_DETALLE } from "./textos";

/** Para qué sirve cada grupo de motores de video; las listas salen en este orden y, dentro, del más rápido al más lento. */
export const CATEGORIAS_VIDEO = {
  rapido: "Rápido, para probar",
  calidad: "Calidad",
  largo: "Tomas largas",
  sonido: "Con sonido propio",
} as const;
export type CategoriaVideo = keyof typeof CATEGORIAS_VIDEO;

export interface ModeloPlano {
  id: string;
  categoria: CategoriaVideo;
  /** Minutos por toma en la RTX 5080 (estimados salvo «rapido»): ordena del más eficiente al menos. */
  minutos: number;
  /** RAM mínima del equipo (GB) para cargarlo; si no alcanza, se muestra pero no se puede elegir ni se baja. */
  ramMinGb?: number;
  nombre: string;
  /** `model_type` de Wan2GP: el nombre de `<Wan2GP>/defaults/<modelType>.json`. */
  modelType: string;
  fps: number;
  /** Cuadros válidos: múltiplo de esto + 1 (Wan: 4; LTX: 8). */
  bloque: number;
  maxSegundos: number;
  resoluciones: Record<Formato, string>;
  /** Sin imagen de inicio no sirve (image-to-video puro). */
  necesitaImagen: boolean;
  licencia: string;
  nota: string;
  /** A la vista de quien no sabe (si no, va en «Más opciones»). */
  simple: boolean;
  /** Para quien no sabe: qué gana y cuánto tarda, sin jerga. */
  descripcion: string;
  /**
   * Corre por internet en la API gratis de NVIDIA (nvidia-visual.ts), no en Wan2GP ni en la tarjeta. Cosmos3
   * Nano está listo para sumarse así (`modelType: "nube:cosmos3-nano"`) cuando su API responda: el 2026-12-16
   * daba 404 con una clave gratis.
   */
  nube?: true;
}

/**
 * Lo que cabe en la RTX 5080 (16 GB) con el manejo de memoria de Wan2GP. TI2V-5B es el mismo modelo que
 * ya se midió con OpenMontage (ESTUDIO.md); los demás quedan para probar antes de usarlos en serio.
 */
const CATALOGO_PLANO: ModeloPlano[] = [
  {
    id: "rapido",
    categoria: "rapido",
    minutos: 2,
    nombre: "Rápido",
    modelType: "ti2v_2_2_fastwan",
    fps: 24,
    bloque: 4,
    maxSegundos: 5,
    resoluciones: { "9:16": "704x1280", "16:9": "1280x704", "1:1": "960x960" },
    necesitaImagen: false,
    licencia: "Apache-2.0 (Wan-AI/Wan2.2-TI2V-5B + FastVideo/FastWan2.2-TI2V-5B)",
    nota: "Wan 2.2 TI2V-5B con FastWan: 3 pasos en vez de 50.",
    simple: true,
    // Medido 2026-11-20 en la RTX 5080: ~100 s de trabajo (texto 33 s, 3 pasos 21 s, armado), VRAM pico 11 GB.
    descripcion: "Unos 2 minutos. Ideal para probar ideas.",
  },
  {
    id: "ti2v",
    categoria: "calidad",
    minutos: 8,
    nombre: "Calidad",
    modelType: "ti2v_2_2",
    fps: 24,
    bloque: 4,
    maxSegundos: 5,
    resoluciones: { "9:16": "704x1280", "16:9": "1280x704", "1:1": "960x960" },
    necesitaImagen: false,
    licencia: LICENCIAS["wan2.2-ti2v-5b"]!,
    nota: "Wan 2.2 TI2V-5B completo (50 pasos): más lento, más detalle.",
    simple: true,
    // Sin medir: ~7 s por paso medido con FastWan × 50 pasos.
    descripcion: "Más detalle y movimiento más limpio, pero tarda bastante más (unos 8 minutos).",
  },
  {
    id: "i2v",
    categoria: "calidad",
    minutos: 5,
    nombre: "Wan 2.2 I2V-A14B",
    modelType: "i2v_2_2",
    fps: 16,
    bloque: 4,
    maxSegundos: 5,
    resoluciones: { "9:16": "480x832", "16:9": "832x480", "1:1": "720x720" },
    necesitaImagen: true,
    licencia: "Apache-2.0 (Wan-AI/Wan2.2-I2V-A14B)",
    nota: "Más movimiento y más fiel a la imagen; 480p, 4 pasos con Lightning.",
    simple: false,
    descripcion: "Muy fiel a la imagen y con más movimiento, con menos resolución.",
  },
  {
    id: "ltx2",
    categoria: "largo",
    minutos: 4,
    nombre: "LTX-2.5 22B destilado (NVFP4)",
    modelType: "ltx2_25_22B_distilled_nvfp4",
    fps: 24,
    bloque: 8,
    maxSegundos: 10,
    resoluciones: { "9:16": "704x1280", "16:9": "1280x704", "1:1": "960x960" },
    necesitaImagen: false,
    // Licencia propia de Lightricks, gratis por debajo de un tope de ingresos: Geeper es para uso propio.
    licencia: "uso personal: LTX-2 Community License de Lightricks",
    nota: "LTX-2.5 destilado, 8 pasos, en NVFP4 (el formato de 4 bits de la RTX 50).",
    simple: false,
    descripcion: "Tomas de hasta 10 segundos con movimiento fluido, en buena resolución.",
  },
  {
    id: "magi2",
    categoria: "sonido",
    minutos: 60,
    // 114B de parámetros (6B activos): los pesos NVFP4 pesan unos 57 GB y se cargan en la RAM.
    ramMinGb: 96,
    nombre: "MAGI-2 Preview 114B",
    modelType: "magi2",
    fps: 12.5,
    bloque: 4,
    maxSegundos: 10,
    resoluciones: { "9:16": "512x896", "16:9": "896x512", "1:1": "640x640" },
    necesitaImagen: false,
    licencia: "Apache-2.0 (SandAI/MAGI-2); generado con WanGP",
    nota: "10 s con su propio sonido (voces, ambiente, efectos). Muy grande: necesita mucha memoria.",
    simple: false,
    descripcion: "Video de 10 segundos con su propio sonido. Muy lento.",
  },
];

/** Por categoría y, dentro de cada una, del más rápido al más lento (función pura). */
export function ordenarPlanos<T extends Pick<ModeloPlano, "categoria" | "minutos">>(lista: readonly T[]): T[] {
  const orden = Object.keys(CATEGORIAS_VIDEO);
  return [...lista].sort((a, b) => orden.indexOf(a.categoria) - orden.indexOf(b.categoria) || a.minutos - b.minutos);
}

export const MODELOS_PLANO: readonly ModeloPlano[] = ordenarPlanos(CATALOGO_PLANO);

/** GB de RAM de este equipo (en WSL, lo que tiene asignado WSL). */
export const ramEquipoGb = () => Math.round(os.totalmem() / 1024 ** 3);
/** ¿Cabe en la memoria de este equipo? */
export const cabeEnRam = (m: Pick<ModeloPlano, "ramMinGb">, ram = ramEquipoGb()) => !m.ramMinGb || ram >= m.ramMinGb;

/**
 * Parte de la RAM que Wan2GP puede fijar para sus pesos (`perc_reserved_mem_max` de mmgp; por defecto, 0,6 en Linux).
 * Con Qwen Edit eso son 18 GB fijos y 22 en total: en una PC de 32 GB con otras cosas abiertas, earlyoom lo cerraba
 * a mitad del lote. Se deja fuera el 10 % que vigila earlyoom y 7 GB para lo que Wan2GP usa aparte. Con menos RAM
 * fija va algo más lento, con el mismo resultado. Los clips largos (por ventanas) usan más aparte: con 7 GB, earlyoom
 * los cerraba en la segunda ventana.
 */
export function ramFijable(libre = os.freemem(), total = os.totalmem(), aparteGb = 7): string {
  return Math.min(0.6, Math.max(0.2, (libre - aparteGb * 1024 ** 3) / total - 0.1)).toFixed(2);
}
const APARTE_LARGO_GB = 11;

export const MODELO_POR_DEFECTO = "rapido";

export function modeloPlano(id: string): ModeloPlano {
  const m = MODELOS_PLANO.find((x) => x.id === id);
  if (!m) throw new Error(`Modelo de plano desconocido: ${id} (hay: ${MODELOS_PLANO.map((x) => x.id).join(", ")})`);
  return m;
}

/** Cuadros para `segundos` (redondeado al bloque del modelo, + 1), entre un bloque y el máximo. */
export function cuadrosPara(m: ModeloPlano, segundos: number): number {
  const s = Math.min(Math.max(segundos, 0), m.maxSegundos);
  const bloques = Math.max(1, Math.round((s * m.fps) / m.bloque));
  const max = Math.floor((m.maxSegundos * m.fps) / m.bloque);
  return Math.min(bloques, max) * m.bloque + 1;
}

export interface PedidoPlano {
  prompt: string;
  formato: Formato;
  segundos: number;
  /** Ruta absoluta de la imagen de inicio. */
  imagen?: string;
  negativo?: string;
  pasos?: number;
  semilla?: number;
}

/** Ajustes de `wgp.py --process`; `custom_settings` (voces) es un objeto. */
export type AjustesWan2gp = Record<string, string | number | string[] | Record<string, string | number>>;

/**
 * Ajustes para `wgp.py --process`. Sólo se fija lo que se pidió; el resto queda con los valores por
 * defecto de cada modelo en Wan2GP (ajustados por modelo: los destilados usan pocos pasos, etc.).
 */
export function ajustesWan2gp(m: ModeloPlano, pedido: PedidoPlano): AjustesWan2gp {
  if (m.necesitaImagen && !pedido.imagen) throw new Error(`${m.nombre} necesita la imagen de inicio`);
  const a: AjustesWan2gp = {
    model_type: m.modelType,
    prompt: pedido.prompt.trim(),
    resolution: m.resoluciones[pedido.formato],
    video_length: cuadrosPara(m, pedido.segundos),
    seed: pedido.semilla !== undefined && pedido.semilla >= 0 ? Math.round(pedido.semilla) : Math.floor(Math.random() * 2147483647),
  };
  if (pedido.negativo?.trim()) a.negative_prompt = pedido.negativo.trim();
  if (pedido.pasos && pedido.pasos > 0) a.num_inference_steps = Math.round(pedido.pasos);
  if (pedido.imagen) {
    // Sin «S» en image_prompt_type, wgp.py ignora image_start y hace texto → video.
    a.image_prompt_type = "S";
    a.image_start = pedido.imagen;
  }
  return a;
}

/**
 * Valores del modelo en `<Wan2GP>/defaults/<modelType>.json` (pasos, guidance, flow_shift…) debajo de los
 * ajustes pedidos, que mandan. Así un modelo destilado usa sus pocos pasos sin depender de que wgp.py
 * complete lo que falta. Sin el archivo (u otro formato), devuelve los ajustes como están.
 */
export function conValoresDelModelo(dirWan2gp: string, ajustes: AjustesWan2gp): AjustesWan2gp {
  let def: Record<string, unknown>;
  try {
    def = JSON.parse(readFileSync(path.join(dirWan2gp, "defaults", `${ajustes.model_type}.json`), "utf8")) as Record<string, unknown>;
  } catch {
    return ajustes;
  }
  const base: AjustesWan2gp = {};
  for (const [k, v] of Object.entries(def)) {
    // «model» describe el modelo (pesos, LoRAs) y lo lee Wan2GP solo; el prompt de ejemplo no sirve.
    if (k === "model" || k === "prompt" || k === "negative_prompt") continue;
    if (typeof v === "string" || typeof v === "number") base[k] = v;
  }
  return { ...base, ...ajustes };
}

/**
 * Pasada de post-proceso (`wgp.py --process archivo.json` con `mode: "edit_postprocessing"`): ampliar y
 * detallar lo que ya está generado, sin volver a generar el video. Wan2GP exige al menos un método
 * (wgp.py `validate_task`: «You must choose at least one Post Processing Method») y valida cada método
 * contra su medio (`postprocessing/spatial_upsamplers.py validate_postprocessing_spatial_upsampling`):
 * Lanczos sirve para imagen y video, los refinadores de cara sólo para video. La plantilla sale de
 * `postprocessing/pid/process_handler.py build_image_queue_settings`.
 */

/** Cómo se amplía o se detalla el rostro. Los métodos son los que registra Wan2GP (`METHOD` de cada bridge). */
export const METODOS_POSTPROCESO = {
  lanczos: "Ampliar (Lanczos)",
  h3facerefine: "Detallar el rostro (H3)",
  taomatefvsr: "Detallar el rostro más (TaoMate)",
} as const;
export type MetodoPostproceso = keyof typeof METODOS_POSTPROCESO;

/** Cuánto se amplía con Lanczos y qué tanto cambia el rostro en cada refiner. */
export const AMPLIACIONES_LANCZOS = [1, 1.5, 2, 2.5, 3, 3.5, 4];
export const FUERZA_ROSTRO: Record<string, number> = { h3facerefine: 0.75, taomatefvsr: 1 };

/** Un refiner de cara: sólo video (Wan2GP lo marca `media: ("video",)`). */
const REFINADORES = new Set(["h3facerefine", "taomatefvsr"]);

export interface PedidoPostproceso {
  /** Imagen o video a mejorar, con su extensión (de ella sale si es imagen o video). */
  fuente: string;
  metodo?: MetodoPostproceso;
  /** × de ampliación (Lanczos): 1–4. Con los refinadores no se usa. */
  factor?: number;
  /** Cuánto cambia el rostro (0–1); por defecto, el de cada refiner en Wan2GP. */
  fuerza?: number;
  prompt?: string;
  semilla?: number;
}

/**
 * Ajustes para mejorar una imagen o un video ya hecho: `spatial_upsampling` lleva «método×escala» y los
 * valores del refiner van en `spatial_postprocessing_parameters`. No pasa por conValoresDelModelo: ese
 * archivo describe la generación (resolución, pasos) y aquí no se genera nada.
 */
export function ajustesPostproceso(p: PedidoPostproceso): AjustesWan2gp {
  const fuente = p.fuente.trim();
  if (!fuente) throw new Error("Falta el archivo que quieres mejorar.");
  const metodo = p.metodo ?? "lanczos";
  if (!(metodo in METODOS_POSTPROCESO)) throw new Error(`Esa pasada no existe: ${metodo} (hay: ${Object.keys(METODOS_POSTPROCESO).join(", ")})`);
  const imagen = esImagenPostproceso(fuente);
  if (imagen === null) throw new Error(`No sé qué archivo es «${path.basename(fuente)}»: necesita ser una imagen o un video.`);
  if (imagen && REFINADORES.has(metodo)) {
    // Wan2GP responde «H3 Face Refiner does not process images»; mejor decirlo antes de gastar la pasada.
    throw new Error(`${METODOS_POSTPROCESO[metodo]} sólo funciona con videos, y «${path.basename(fuente)}» es una imagen.`);
  }
  const a: AjustesWan2gp = {
    mode: "edit_postprocessing",
    model_type: MODELO_POSTPROCESO,
    prompt: (p.prompt ?? "").trim() || PROMPT_POSTPROCESO[metodo],
    image_mode: imagen ? 1 : 0,
    video_source: fuente,
    // Un cuadro por toma: la pasada no genera nada nuevo.
    video_length: 1,
    keep_frames_video_source: "1",
    temporal_upsampling: "",
    spatial_upsampling: valorPostproceso(metodo, p.factor),
    film_grain_intensity: 0,
    film_grain_saturation: 0.5,
    postprocess_audio: "",
    repeat_generation: 1,
    batch_size: 1,
    seed: p.semilla !== undefined && p.semilla >= 0 ? Math.round(p.semilla) : Math.floor(Math.random() * 2147483647),
  };
  if (REFINADORES.has(metodo)) {
    const fuerza = p.fuerza ?? FUERZA_ROSTRO[metodo]!;
    if (!(fuerza >= 0 && fuerza <= 1) || Math.abs(fuerza * 20 - Math.round(fuerza * 20)) > 1e-9) {
      throw new Error(`El detalle del rostro va de 0 a 1 en pasos de 0,05: llegó ${fuerza}.`);
    }
    // Las claves que el método no declara las ignora Wan2GP; «face_strength» la declara cada refiner.
    a.spatial_postprocessing_parameters = { face_strength: fuerza };
  } else if (p.fuerza !== undefined) {
    throw new Error(`${METODOS_POSTPROCESO[metodo]} no cambia el rostro: usa ${Object.keys(REFINADORES).join(" o ")} para eso.`);
  }
  return a;
}

/** El modelo de la pasada: sólo se nombra en el JSON, wgp.py lo quita al validar (`validate_task`). */
const MODELO_POSTPROCESO = "postproceso";

const PROMPT_POSTPROCESO: Record<MetodoPostproceso, string> = {
  lanczos: "Upsample this image keeping every detail exactly as it is",
  h3facerefine: "Restore natural, sharp, stable eyes, mouth and skin with fine facial detail. Do not change the person.",
  taomatefvsr: "Restore natural, sharp, stable eyes, mouth and skin with fine facial detail. Do not change the person.",
};

/**
 * «método×escala» tal como lo escribe Wan2GP (`spatial_upsamplers.py format_multiplier_value`, con punto:
 * «lanczos*1.5»). Lo lee `parse_multiplier_suffix` con `float(suffix)`: un guion bajo no lo aceptaría.
 */
function valorPostproceso(metodo: MetodoPostproceso, factor?: number): string {
  if (!REFINADORES.has(metodo)) {
    const x = factor ?? 1;
    if (!(AMPLIACIONES_LANCZOS.some((a) => Math.abs(a - x) < 1e-9))) {
      throw new Error(`Para ampliar hay que elegir una de estas: ${AMPLIACIONES_LANCZOS.join("×, ")}×.`);
    }
    return `lanczos*${formato(x)}`;
  }
  return metodo;
}

/** Como Wan2GP `format_multiplier`: entero sin decimales y, si no, el número sin ceros de sobra. */
const formato = (n: number) => String(Number(n.toFixed(3)));

/** true imagen, false video, null extensión desconocida (la lista es la de Wan2GP shared/utils/utils.py). */
const EXTENSIONES_IMAGEN = new Set([".png", ".jpg", ".jpeg", ".bmp", ".gif", ".webp", ".tif", ".tiff", ".jfif", ".pjpeg", ".svg"]);
function esImagenPostproceso(ruta: string): boolean | null {
  const ext = path.extname(ruta).toLowerCase();
  if (EXTENSIONES_IMAGEN.has(ext)) return true;
  if (MEDIOS.has(ext) || [".avi", ".m4v"].includes(ext)) return false;
  return null;
}

// ---------------------------------------------------------------------------------------------------
// Lectura de la salida de wgp.py (función pura, probada en tests/wan2gp.test.ts)

export type Fase = "esperando" | "cargando" | "codificando" | "generando" | "decodificando" | "guardando" | "descargando";

export interface Avance {
  fase: Fase;
  /** 0..1, nunca baja. */
  avance: number;
  paso?: number;
  pasos?: number;
  bytes?: number;
  /** Con «esperando»: quién usa la tarjeta. */
  quien?: string;
  /**
   * Videos largos (InfiniteTalk, el presentador y el protagonista): Wan2GP los genera por partes
   * («Sliding Window 3/10») y cada parte repite codificar → pasos → armar. Ésta es la parte y cuántas son.
   */
  ventana?: number;
  ventanas?: number;
}

const FASES: Record<Exclude<Fase, "esperando" | "guardando" | "descargando">, [number, number]> = {
  cargando: [0.02, 0.1],
  codificando: [0.1, 0.12],
  generando: [0.12, 0.9],
  decodificando: [0.9, 0.99],
};

const sinAnsi = (t: string) => String(t).replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, "");

function faseDe(etiqueta: string): keyof typeof FASES | null {
  if (/^Denoising/i.test(etiqueta)) return "generando";
  if (/^VAE Decoding/i.test(etiqueta)) return "decodificando";
  if (/^Encoding/i.test(etiqueta)) return "codificando";
  if (/^Loading/i.test(etiqueta)) return "cargando";
  return null;
}

/**
 * Lector con estado: recibe trozos de stdout/stderr y devuelve eventos sólo cuando algo cambió. La carga
 * tiene subfases con su propio contador (3/3 y luego 0/12), así que el avance total nunca retrocede.
 */
export function crearLectorAvance(): (trozo: string) => Avance[] {
  let resto = "";
  let ultimo = "";
  let maximo = 0;
  return (trozo) => {
    const lineas = (resto + sinAnsi(trozo).replace(/\r/g, "\n")).split("\n");
    resto = lineas.pop() ?? "";
    const eventos: Avance[] = [];
    for (const linea of lineas) {
      let e: Avance | null = null;
      const m = linea.match(/\[(\d+)\/(\d+)\]\s+([A-Za-z][^|[]*)/);
      // «[2/4] Sliding Window 3/10 - Denoising»: la fase va después del guion, y el avance es de todo el video.
      const v = m?.[3]!.match(/^Sliding Window (\d+)\/(\d+)\s*-\s*(.+)$/);
      const fase = m ? faseDe((v ? v[3]! : m[3]!).trim()) : null;
      if (m && v && fase) {
        const paso = Number(m[1]);
        const pasos = Number(m[2]);
        const ventana = Number(v[1]);
        const ventanas = Math.max(1, Number(v[2]));
        // Dentro de cada parte: codificar es el comienzo, los pasos el grueso y armar el final.
        const dentro = fase === "generando" ? (pasos > 0 ? Math.min(1, paso / pasos) * 0.85 : 0) : fase === "decodificando" ? 0.85 + 0.15 * (pasos > 0 ? Math.min(1, paso / pasos) : 0) : 0;
        const [de, a] = [FASES.generando[0], FASES.decodificando[1]];
        e = { fase: "generando", paso, pasos, ventana, ventanas, avance: de + (a - de) * ((ventana - 1 + dentro) / ventanas) };
        if (fase !== "generando") e = { ...e, paso: undefined, pasos: undefined };
      } else if (m && fase) {
        const paso = Number(m[1]);
        const pasos = Number(m[2]);
        const [de, a] = FASES[fase];
        e = { fase, paso, pasos, avance: de + (a - de) * (pasos > 0 ? Math.min(1, paso / pasos) : 0) };
      } else if (/^\s*Loading Model /.test(linea)) {
        e = { fase: "cargando", avance: FASES.cargando[0] };
      } else if (/Saving File/.test(linea)) {
        e = { fase: "guardando", avance: 0.99 };
      }
      if (!e) continue;
      const clave = `${e.fase}:${e.ventana ?? ""}:${e.paso ?? ""}/${e.pasos ?? ""}`;
      if (clave === ultimo) continue;
      ultimo = clave;
      maximo = Math.max(maximo, e.avance);
      eventos.push({ ...e, avance: maximo });
    }
    return eventos;
  };
}

const lineasNoVacias = (t: string) =>
  sinAnsi(t)
    .replace(/\r/g, "\n")
    .split("\n")
    .map((l) => l.trimEnd())
    .filter((l) => l.trim());

export const colaLog = (salida: string, n = 15) => lineasNoVacias(salida).slice(-n).join("\n");

/** El archivo que dice wgp.py («Video file saved to Path: …»); si hubo posproceso, gana la última línea. */
export function rutaGuardada(salida: string): string | null {
  const ms = [...sinAnsi(salida).matchAll(/saved to Path:\s*(.+?)\s*$/gm)];
  return ms.length ? ms[ms.length - 1]![1]! : null;
}

function explicarFallo(salida: string): string | null {
  const t = sinAnsi(salida);
  if (/out of memory|OutOfMemoryError/i.test(t)) {
    return "La GPU se quedó sin memoria (VRAM). Prueba con menos segundos, otro modelo o cierra programas de Windows que usen la GPU.";
  }
  const falta = t.match(/File not found for '([^']+)':\s*(.+)$/m);
  if (falta) return `No se encontró el archivo de «${falta[1]}»: ${falta[2]!.trim()}`;
  const error = lineasNoVacias(t).reverse().find((l) => /^\[ERROR\]/.test(l.trim()));
  if (error) return error.trim().replace(/^\[ERROR\]\s*/, "");
  if (/Traceback \(most recent call last\)/.test(t)) {
    const exc = lineasNoVacias(t).reverse().find((l) => /^[A-Za-z_.]+(Error|Exception)\b/.test(l.trim()));
    if (exc) return exc.trim();
  }
  return null;
}

export type ResultadoCorrida = { ok: true; ruta: string | null } | { ok: false; error: string };

const SIN_RAM = "A la computadora se le acabó la memoria y hubo que parar. Cierra lo que no uses, espera a que terminen otras tareas y pulsa «Volver a intentar», o elige un video más corto.";

/** ¿La corrida dejó el video? Éxito = código 0 y «Queue completed: N/N». */
export function resumirCorrida(codigo: number | null, senal: string | null, salida: string): ResultadoCorrida {
  const r = sinAnsi(salida).match(/Queue completed:\s*(\d+)\/(\d+) tasks/);
  const hechas = r ? Number(r[1]) : 0;
  const total = r ? Number(r[2]) : 0;
  if (!senal && codigo === 0 && total > 0 && hechas === total) return { ok: true, ruta: rutaGuardada(salida) };
  // SIGTERM que wgp.py traduce a su código de salida: aquí lo manda earlyoom al quedar menos del 10 % de la RAM.
  if (!senal && (codigo === 241 || codigo === 143)) {
    return { ok: false, error: `${SIN_RAM}${SEPARADOR_DETALLE}Wan2GP salió con código ${codigo}.\n\n${colaLog(salida)}` };
  }
  const motivo = senal
    ? `Wan2GP se detuvo (${senal}).`
    : explicarFallo(salida) ?? (r ? `Wan2GP terminó ${hechas} de ${total} tareas.` : `Wan2GP salió con código ${codigo}.`);
  return { ok: false, error: `${motivo}\n\n${colaLog(salida)}` };
}

// ---------------------------------------------------------------------------------------------------
// Instalación

export interface InstalacionWan2gp {
  dir: string;
  python: string;
  wgp: string;
}

export function instalacionWan2gp(dir = WAN2GP_DIR, python = WAN2GP_PYTHON): InstalacionWan2gp {
  return { dir, python, wgp: path.join(dir, "wgp.py") };
}

/** null si está lista; si no, qué falta (en palabras de la persona). */
export function faltaEnInstalacion(i: InstalacionWan2gp): string | null {
  if (!existsSync(i.dir)) return `No está Wan2GP en ${i.dir} (instálalo o define GEEPER_WAN2GP)`;
  if (!existsSync(i.wgp)) return `No hay wgp.py en ${i.dir}: ¿es la carpeta de Wan2GP?`;
  if (!existsSync(i.python)) return `No está el Python de Wan2GP: ${i.python} (o define GEEPER_WAN2GP_PYTHON)`;
  return null;
}


/**
 * Dónde guarda Wan2GP un peso, dentro de `ckpts`: «url|carpeta» lo pone en esa subcarpeta (así baja
 * Chatterbox a `ckpts/chatterbox/`); sin «|», en `ckpts` directo. Igual que `extract_alternate_path` de
 * Wan2GP (shared/utils/files_locator.py). Función pura.
 */
export function rutaPeso(url: string): string {
  const [direccion = "", carpeta] = url.split("|");
  const archivo = path.basename(direccion);
  if (!carpeta || carpeta.startsWith("%")) return archivo;
  const limpia = path.normalize(carpeta).replace(/^(\.\.[/\\])+/, "").replace(/^[/\\]+/, "");
  return path.join(limpia, archivo);
}

/**
 * Estado de cada modelo en esa instalación: «listo» (definido y con algún archivo de pesos en ckpts/),
 * «sin-pesos» (los baja Wan2GP la primera vez), «definido» (no se pudo saber qué pesos usa) o
 * «no-existe» (esa versión de Wan2GP no lo trae).
 */
export function estadoModelos(i: InstalacionWan2gp, modelos: readonly Pick<ModeloPlano, "id" | "modelType">[] = MODELOS_PLANO): Record<string, "listo" | "sin-pesos" | "definido" | "no-existe"> {
  const r: Record<string, "listo" | "sin-pesos" | "definido" | "no-existe"> = {};
  for (const m of modelos) {
    // Los de internet (nvidia-visual.ts) no viven en Wan2GP: siempre están.
    if (m.modelType.startsWith("nube:")) {
      r[m.id] = "definido";
      continue;
    }
    const def = path.join(i.dir, "defaults", `${m.modelType}.json`);
    if (!existsSync(def)) {
      r[m.id] = "no-existe";
      continue;
    }
    let urls: unknown = null;
    try {
      urls = (JSON.parse(readFileSync(def, "utf8")) as { model?: { URLs?: unknown } }).model?.URLs;
      // «URLs» puede nombrar otro modelo cuyos pesos usa (FastWan usa los de ti2v_2_2).
      if (typeof urls === "string") urls = (JSON.parse(readFileSync(path.join(i.dir, "defaults", `${urls}.json`), "utf8")) as { model?: { URLs?: unknown } }).model?.URLs;
    } catch {
      /* definición ilegible */
    }
    if (!Array.isArray(urls) || urls.length === 0) {
      r[m.id] = "definido";
      continue;
    }
    r[m.id] = urls.some((u) => existsSync(path.join(i.dir, "ckpts", rutaPeso(String(u))))) ? "listo" : "sin-pesos";
  }
  return r;
}

function tamanoCarpeta(dir: string): number {
  let total = 0;
  let entradas;
  try {
    entradas = readdirSync(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const e of entradas) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) total += tamanoCarpeta(p);
    else if (e.isFile()) {
      try {
        total += statSync(p).size;
      } catch {
        /* se movió mientras se medía */
      }
    }
  }
  return total;
}

const MEDIOS = new Set([".mp4", ".mkv", ".mov", ".webm"]);
const IMAGENES = new Set([".png", ".jpg", ".jpeg", ".webp"]);
const AUDIOS = new Set([".wav", ".mp3", ".flac", ".ogg", ".m4a", ".aac"]);
/** Lo que puede dejar una pasada de post-proceso: la imagen o el video ampliado, y el audio si se cambió. */
const MEDIA_POSTPROCESO = new Set([...MEDIOS, ...IMAGENES, ...AUDIOS]);

/** Archivos de ese tipo en `dir`, del más viejo al más nuevo (Wan2GP no anuncia la ruta de las imágenes). */
function archivosDe(dir: string, tipos: Set<string>): string[] {
  let nombres: string[];
  try {
    nombres = readdirSync(dir);
  } catch {
    return [];
  }
  return nombres
    .filter((n) => tipos.has(path.extname(n).toLowerCase()))
    .map((n) => ({ p: path.join(dir, n), t: statSync(path.join(dir, n)).mtimeMs }))
    .sort((a, b) => a.t - b.t || a.p.localeCompare(b.p))
    .map((x) => x.p);
}

/** Los audios que ya salieron de una corrida en marcha. */
export const audiosDe = (dirCorrida: string) => archivosDe(path.join(dirCorrida, "out"), AUDIOS);

const videoMasNuevo = (dir: string): string | null => archivosDe(dir, MEDIOS).at(-1) ?? null;

/** El que lleva la marca de esta pasada (la semilla); si no hay ninguno con esa marca, null. */
function archivoNuevo(nuevos: string[], marca: string): string | null {
  return nuevos.filter((f) => path.basename(f).includes(marca)).at(-1) ?? null;
}

/**
 * Marcador para medir el reloj de la carpeta: se escribe justo antes de lanzar y su fecha es «al empezar».
 * No se usa Date.now(): en algunos entornos (VM suspendida, reloj que se congela dentro del proceso) los
 * archivos creados durante una pasada rápida llevan una fecha anterior a la del padre.
 */
function anclaEn(out: string): number {
  const archivo = path.join(out, ".geeper-inicio");
  try {
    writeFileSync(archivo, "");
    return statSync(archivo).mtimeMs;
  } catch {
    return Date.now();
  } finally {
    try {
      unlinkSync(archivo);
    } catch {
      /* si no se pudo borrar, no pasa nada: la pasada sólo mira el out */
    }
  }
}

/**
 * Lo que apareció en «out» durante esta pasada: con la marca de la semilla o más nuevo que el marcador.
 * Se releen los nombres aquí y no una lista previa: al cerrar, el sistema aún puede no mostrar lo que el hijo
 * escribió (se midió en WSL2: el archivo se ve desde otro proceso pero la lectura del directorio sale vacía).
 */
function archivosDeLaPasada(out: string, ancla: number): string[] {
  let nombres: string[];
  try {
    nombres = readdirSync(out);
  } catch {
    return [];
  }
  const todos = nombres
    .filter((n) => MEDIA_POSTPROCESO.has(path.extname(n).toLowerCase()))
    .map((n) => path.join(out, n))
    .sort((a, b) => a.localeCompare(b));
  return todos.filter((f) => {
    try {
      return statSync(f).mtimeMs >= ancla - 1000;
    } catch {
      return false;
    }
  });
}

/**
 * Mata wgp.py y lo que haya lanzado (ffmpeg, compiladores): tiene su propio grupo de procesos. SIGTERM a
 * todo el grupo y, si a los 5 s el grupo sigue vivo, SIGKILL (WRK-03: se mira el grupo y no el hijo
 * directo, que con gpu-solo es gpu-lock y muere enseguida). Con gpu-solo, el SIGKILL va sólo al Python:
 * matar el bash de gpu-solo antes de su `trap` dejaría detenidos los contenedores de MPT.
 */
function matarWan2gp(hijo: ChildProcess, i: InstalacionWan2gp, conGpuSolo: boolean) {
  matarArbol(hijo, { patronDuro: conGpuSolo ? patronComando(i.python) : undefined });
}

const TOPE_SALIDA = 2 * 1024 * 1024;

function lanzar(i: InstalacionWan2gp, argsPedidos: string[], conGpuSolo: boolean, aparteGb?: number) {
  // La mejor atención instalada en su venv (sage > flash > sdpa); ver atencion.ts.
  const args = [...argsAtencionWan2gp(elegirAtencion(atencionInstalada(i.python))), ...argsPedidos];
  const c = conGpuSolo ? comandoGpuSolo(i.python, [i.wgp, ...args]) : { cmd: i.python, args: [i.wgp, ...args] };
  return spawn(c.cmd, c.args, {
    cwd: i.dir,
    env: {
      ...process.env,
      PYTHONUNBUFFERED: "1",
      // Igual que correr(): en Windows Python usa la página de códigos del sistema si no.
      PYTHONUTF8: "1",
      PYTHONIOENCODING: "utf-8",
      // wgp.py importa GitPython (sólo lo usa su gestor de plugins); sin Git en el PATH, el import
      // revienta. La app no instala Git, así que se silencia: Geeper no usa los plugins.
      GIT_PYTHON_REFRESH: "quiet",
      ...(process.platform === "linux" && !process.env.perc_reserved_mem_max && { perc_reserved_mem_max: ramFijable(undefined, undefined, aparteGb) }),
      PYTORCH_CUDA_ALLOC_CONF: process.env.PYTORCH_CUDA_ALLOC_CONF ?? "expandable_segments:True",
    },
    // Grupo propio en POSIX: cancelar llega a todo el árbol.
    detached: process.platform !== "win32",
    windowsHide: true,
  });
}

function juntarSalida(hijo: ChildProcess, alTrozo?: (t: string) => void): () => string {
  let salida = "";
  const h = (d: Buffer) => {
    const t = d.toString();
    salida = (salida + t).slice(-TOPE_SALIDA);
    alTrozo?.(t);
  };
  hijo.stdout?.on("data", h);
  hijo.stderr?.on("data", h);
  return () => salida;
}

/** `wgp.py --process <ajustes> --dry-run`: valida la instalación y los ajustes sin generar ni usar la GPU. */
export async function probarWan2gp(i: InstalacionWan2gp, ajustes: AjustesWan2gp, dirCorrida: string): Promise<{ ok: boolean; mensaje: string }> {
  const falta = faltaEnInstalacion(i);
  if (falta) return { ok: false, mensaje: falta };
  await fs.mkdir(dirCorrida, { recursive: true });
  const archivo = path.join(dirCorrida, "prueba.json");
  await fs.writeFile(archivo, JSON.stringify(conValoresDelModelo(i.dir, ajustes), null, 2));
  const hijo = lanzar(i, ["--process", archivo, "--dry-run"], false);
  const salida = juntarSalida(hijo);
  return new Promise((ok) => {
    hijo.on("error", (e) => ok({ ok: false, mensaje: `No arrancó ${i.python}: ${e.message}` }));
    hijo.on("close", (codigo) => {
      const m = salida().match(/Validation complete\.\s*(\d+)\/(\d+) task(?:\(s\))?/);
      if (codigo === 0 && m && m[1] === m[2] && Number(m[2]) > 0) ok({ ok: true, mensaje: "Wan2GP validó la tarea de prueba." });
      else ok({ ok: false, mensaje: colaLog(salida(), 8) || `Salió con código ${codigo}` });
    });
  });
}

/**
 * Mejora un archivo ya generado (`ajustesPostproceso`) y devuelve la ruta del que quedó. Es una pasada corta:
 * Lanczos amplía en CPU («negligible VRAM», docstring de `postprocessing/lanczos/wgp_bridge.py`) y los
 * refinadores de cara son unos cuadros, así que **no se toma la GPU** (ni candado ni gpu-solo) para no
 * frenar al resto mientras alguien está viendo algo. Sí revisa el disco, como cualquier corrida.
 */
export async function correrPostproceso(
  i: InstalacionWan2gp,
  ajustes: AjustesWan2gp,
  dirCorrida: string,
  op: { signal?: AbortSignal; log?: (l: string) => void } = {},
): Promise<string> {
  const falta = faltaEnInstalacion(i);
  if (falta) throw new Error(falta);
  const fuente = String(ajustes.video_source ?? "");
  if (!existsSync(fuente)) throw new Error(`No se encontró «${path.basename(fuente)}» para mejorar (${fuente}).`);
  await exigirEspacio(dirCorrida, BYTES_GENERACION_WAN, "mejorar este archivo con IA");
  const out = path.join(dirCorrida, "out");
  await fs.mkdir(out, { recursive: true });
  const ancla = anclaEn(out);
  // Sin conValoresDelModelo: aquí no se elige modelo ni resolución, sólo la pasada.
  const archivo = path.join(dirCorrida, "ajustes.json");
  await fs.writeFile(archivo, JSON.stringify(ajustes, null, 2));

  if (op.signal?.aborted) throw new Error("Cancelado");
  // Igual que generarPlano: se le dice dónde guardar para poder buscar el resultado en «out» de la corrida.
  const hijo = lanzar(i, ["--process", archivo, "--output-dir", out], false);
  anotarProceso(hijo, "Wan2GP");
  const salida = juntarSalida(hijo, op.log ? (t) => op.log!(t) : undefined);
  const cancelar = () => matarWan2gp(hijo, i, false);
  op.signal?.addEventListener("abort", cancelar, { once: true });
  try {
    return await new Promise<string>((ok, mal) => {
      // Sin esto el error de arranque se queda sin leer: el «close» llega con código 1 y sin explicación.
      hijo.stderr?.resume();
      hijo.on("error", (e) => mal(new Error(`No arrancó Wan2GP (${i.python}): ${e.message}`)));
      hijo.on("close", (codigo, senal) => {
        const texto = salida();
        void fs.writeFile(path.join(dirCorrida, "wgp.log"), texto).catch(() => {});
        const r = resumirCorrida(codigo, senal, texto);
        // Wan2GP anuncia la ruta del video y no la de las imágenes: si no la dice, se toma lo que apareció en
        // «out» durante esta pasada (por el nombre con la semilla o por ser más nuevo que el marcador).
        const marca = `seed${Number(ajustes.seed)}_`;
        const nuevos = archivosDeLaPasada(out, ancla);
        const ruta = (r.ok && r.ruta && existsSync(r.ruta) ? r.ruta : null) ?? archivoNuevo(nuevos, marca) ?? nuevos.at(-1);
        // Vía alterna de éxito: si el texto no alcanzó a leerse (en algunos entornos los hijos escriben en un
        // socket y al padre no le llega nada) pero salió con 0, sin señal, y quedó un archivo mejorado, vale.
        if (!r.ok && !(codigo === 0 && !senal && ruta)) return mal(new Error(r.error));
        if (!ruta) return mal(new Error(`Wan2GP dijo que terminó pero no hay un archivo mejorado en ${out}.\n\n${colaLog(texto)}`));
        ok(ruta);
      });
    });
  } finally {
    op.signal?.removeEventListener("abort", cancelar);
  }
}

export interface OpcionesGenerar {
  instalacion: InstalacionWan2gp;
  ajustes: AjustesWan2gp;
  /** Carpeta de la corrida: ajustes.json, wgp.log y out/. */
  dirCorrida: string;
  alAvanzar?: (a: Avance) => void;
  log?: (l: string) => void;
  signal?: AbortSignal;
  /** Por defecto, gpu-solo si existe (pausa Ollama y el servidor de imágenes de MPT); si no, el candado de gpu.ts. */
  gpuSolo?: boolean;
  /**
   * Quien llama ya tiene toda la tarjeta (gpu-solo o el candado) para un trabajo más largo y la suelta él:
   * Juegos alterna el modelo de texto con dibujos. Sin esto, Wan2GP esperaría un candado que nunca se suelta.
   */
  candadoTomado?: boolean;
}

/**
 * Genera el plano y devuelve la ruta del video. Toma toda la GPU: puede tardar varios minutos, más la
 * primera vez de cada modelo (Wan2GP baja los pesos a `ckpts/` sin decir nada; el avance sale del
 * tamaño de esa carpeta).
 */
/** Lo que baja Wan2GP la primera vez que usa un modelo (los más grandes, unos 30 GB con su codificador). */
export const BYTES_MODELO_WAN = 30e9;
/** Lo que ocupa una generación ya con el modelo en el disco (cuadros, video y copia al proyecto). */
export const BYTES_GENERACION_WAN = 2e9;

/**
 * Antes de correr Wan2GP (DSC-05): si el modelo todavía no tiene sus pesos, Wan2GP los baja (decenas de
 * GB, sin avisar); si no caben con la reserva, se dice en palabras simples y no se empieza.
 */
export async function revisarEspacioWan2gp(i: InstalacionWan2gp, modelType: string, dirCorrida: string, o?: OpcionesEspacio) {
  const estado = modelType ? estadoModelos(i, [{ id: modelType, modelType } as ModeloPlano])[modelType] : undefined;
  if (estado === "sin-pesos") return exigirEspacio(path.join(i.dir, "ckpts"), BYTES_MODELO_WAN, "bajar el modelo que anima los videos (la primera vez)", o);
  return exigirEspacio(dirCorrida, BYTES_GENERACION_WAN, "crear este video con IA", o);
}

export async function generarPlano(op: OpcionesGenerar): Promise<string> {
  return (await correrWan2gp(op, "video"))[0]!;
}

/**
 * Varios videos del mismo modelo en una sola corrida de Wan2GP: el modelo se carga una vez (~2,5 min con
 * InfiniteTalk) y no una por video. Cada uno necesita su `seed` (distinta): el archivo se reconoce por ella.
 * Devuelve la ruta de cada uno en el mismo orden, o null si ése falló (los demás sirven igual).
 */
export async function generarPlanos(op: Omit<OpcionesGenerar, "ajustes"> & { ajustes: AjustesWan2gp[] }): Promise<(string | null)[]> {
  const semillas = op.ajustes.map((a) => Number(a.seed));
  if (semillas.some((s) => !Number.isInteger(s) || s < 0) || new Set(semillas).size !== semillas.length) throw new Error("Cada video del lote necesita su propia semilla");
  return correrWan2gp({ ...op, ajustes: op.ajustes[0]! }, "video", op.ajustes);
}

/**
 * Lote: la ruta de cada semilla según lo que dijo wgp.py. Gana la última que existe (el posproceso, o el
 * video sin posprocesar si ése falló). Si la línea no está (la salida guardada tiene tope), se busca en
 * `out` el video con esa semilla en el nombre. `existe` se inyecta para las pruebas.
 */
export function rutasPorSemilla(salida: string, semillas: number[], out?: string, existe: (r: string) => boolean = existsSync, extensiones: Set<string> = MEDIOS): (string | null)[] {
  const rutas = [...sinAnsi(salida).matchAll(/saved to Path:\s*(.+?)\s*$/gm)].map((m) => m[1]!);
  // Del más viejo al más nuevo: gana el último con esa semilla.
  const enCarpeta = out && existe(out) ? archivosDe(out, extensiones) : [];
  return semillas.map((s) => {
    const marca = `seed${s}_`;
    return rutas.filter((r) => path.basename(r).includes(marca) && existe(r)).at(-1)
      ?? enCarpeta.filter((r) => path.basename(r).includes(marca)).at(-1)
      ?? null;
  });
}

/**
 * Genera imágenes (modelos de imagen de Wan2GP con `image_mode: 1`, p. ej. Z-Image o Qwen Edit) y devuelve
 * sus rutas en el orden en que se guardaron (con `batch_size`, una por toma).
 */
export async function generarImagenes(op: OpcionesGenerar): Promise<string[]> {
  return (await correrWan2gp(op, "imagen")) as string[];
}

/** Varias imágenes con ajustes distintos en una sola carga del modelo (cada una con su `seed`). */
export async function generarImagenesLote(op: Omit<OpcionesGenerar, "ajustes"> & { ajustes: AjustesWan2gp[] }): Promise<(string | null)[]> {
  revisarSemillas(op.ajustes);
  return correrWan2gp({ ...op, ajustes: op.ajustes[0]! }, "imagen", op.ajustes);
}

/** Varios audios (p. ej. la voz de cada escena) en una sola carga del modelo (cada uno con su `seed`). */
export async function generarAudiosLote(op: Omit<OpcionesGenerar, "ajustes"> & { ajustes: AjustesWan2gp[] }): Promise<(string | null)[]> {
  revisarSemillas(op.ajustes);
  return correrWan2gp({ ...op, ajustes: op.ajustes[0]! }, "audio", op.ajustes);
}

function revisarSemillas(ajustes: AjustesWan2gp[]) {
  const semillas = ajustes.map((a) => Number(a.seed));
  if (semillas.some((s) => !Number.isInteger(s) || s < 0) || new Set(semillas).size !== semillas.length) throw new Error("Cada pedido del lote necesita su propia semilla");
}

/**
 * Genera audio (modelos `audio_only` de Wan2GP, p. ej. ACE-Step para música) y devuelve la ruta del
 * archivo. Wan2GP lo guarda en `--output-dir` sin anunciar la ruta: se toma el más nuevo de esta corrida.
 */
export async function generarAudio(op: OpcionesGenerar): Promise<string> {
  return (await correrWan2gp(op, "audio"))[0]!;
}

/** Wan2GP se colgó y se cerró. Quien prueba otro camino al fallar debe dejarlo pasar: la tarjeta sólo la relanza la persona. */
export class Wan2gpColgado extends Error {
  constructor(limiteMs: number, salida: string) {
    super(`La IA dejó de responder (${Math.max(1, Math.round(limiteMs / 60_000))} min sin señales de avance). Geeper la cerró para soltar la tarjeta de video. Pulsa «Volver a intentar» cuando quieras.${SEPARADOR_DETALLE}${colaLog(salida)}`);
    this.name = "Wan2gpColgado";
  }
}

/** Cuánto puede estar Wan2GP sin dar señales antes de cerrarlo (`GEEPER_WAN2GP_SIN_SENALES_MIN`, 30 min si no se define). */
function limiteSinSenales(): number {
  const min = Number(process.env.GEEPER_WAN2GP_SIN_SENALES_MIN);
  return (min > 0 ? min : 30) * 60_000;
}

/**
 * Lo que cambia mientras Wan2GP trabaja callado: el tamaño de los modelos (bajando) y, en Linux, lo que su
 * grupo de procesos lee y escribe en el disco (cargando un modelo pesado). El uso de CPU no sirve: un
 * proceso colgado en CUDA también lo gasta.
 */
function huellaActividad(pgid: number | undefined, ckpts: string): string {
  const partes = [String(tamanoCarpeta(ckpts))];
  if (process.platform !== "linux") return partes[0]!;
  for (const pid of readdirSync("/proc").filter((n) => /^\d+$/.test(n))) {
    try {
      const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
      // Tras el nombre entre paréntesis: [2] es el grupo y [9], las páginas traídas del disco (modelos mapeados).
      const campos = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
      if (Number(campos[2]) !== pgid) continue;
      partes.push(pid, campos[9]!, ...(readFileSync(`/proc/${pid}/io`, "utf8").match(/^(?:read|write)_bytes: \d+/gm) ?? []));
    } catch {
      /* terminó mientras se miraba */
    }
  }
  return partes.join(" ");
}

/** ¿gpu-lock ya le dio la tarjeta a este proceso? (`sh`, gpu-solo y gpu-lock se reemplazan con exec: es el mismo PID.) */
function tieneElTurno(pid: number | undefined): boolean {
  try {
    return readFileSync(`${GPU_LOCK_FILE}.owner`, "utf8").startsWith(`pid ${pid} `);
  } catch {
    return false;
  }
}

/** Tras cerrar un Wan2GP colgado, cuánto se espera a que gpu-solo restaure la IA de MPT antes de cortar todo el grupo. */
const GRACIA_COLGADO_MS = 60_000;

type TipoCorrida = "video" | "imagen" | "audio";

/** Lo que dejó una corrida que terminó sola; lanza el error que se le muestra a la persona. */
function resultadoDe({ codigo, senal, salida, out, inicio, tipo, lote, cancelado }: {
  codigo: number | null; senal: NodeJS.Signals | null; salida: string; out: string; inicio: number; tipo: TipoCorrida; lote?: AjustesWan2gp[]; cancelado: boolean;
}): (string | null)[] {
  const vacia = (que: string) => new Error(`Wan2GP dijo que terminó pero no hay ${que} en ${out}.\n\n${colaLog(salida)}`);
  const r = resumirCorrida(codigo, senal, salida);
  if (lote) {
    // Un video que falla no tumba a los demás: se devuelve lo que salió (null en los que no).
    const ext = { imagen: IMAGENES, audio: AUDIOS, video: MEDIOS }[tipo];
    const rutas = senal || cancelado ? [] : rutasPorSemilla(salida, lote.map((a) => Number(a.seed)), out, existsSync, ext);
    if (!rutas.some(Boolean)) throw r.ok ? vacia({ imagen: "imágenes", audio: "audios", video: "videos" }[tipo]) : new Error(r.error);
    return rutas;
  }
  if (!r.ok) throw new Error(r.error);
  if (tipo === "video") {
    const ruta = r.ruta && existsSync(r.ruta) ? r.ruta : videoMasNuevo(out);
    if (!ruta) throw vacia("video");
    return [ruta];
  }
  // Sólo los de esta corrida (si la carpeta se reusó, los viejos no cuentan).
  const nuevos = archivosDe(out, tipo === "imagen" ? IMAGENES : AUDIOS).filter((f) => statSync(f).mtimeMs >= inicio - 1000);
  if (!nuevos.length) throw vacia(tipo === "imagen" ? "imágenes" : "audio");
  return tipo === "imagen" ? nuevos : nuevos.slice(-1);
}

/** Revisa la instalación y el espacio, y deja los ajustes escritos en la carpeta de la corrida. */
async function prepararCorrida({ instalacion: i, ajustes, dirCorrida, log }: OpcionesGenerar, lote?: AjustesWan2gp[]) {
  const falta = faltaEnInstalacion(i);
  if (falta) throw new Error(falta);
  await revisarEspacioWan2gp(i, String(ajustes.model_type ?? ""), dirCorrida);
  await aplicarParchesWan2gp(i.dir, log);
  const out = path.join(dirCorrida, "out");
  await fs.mkdir(out, { recursive: true });
  const archivo = path.join(dirCorrida, "ajustes.json");
  await fs.writeFile(archivo, JSON.stringify(lote ? lote.map((a) => conValoresDelModelo(i.dir, a)) : conValoresDelModelo(i.dir, ajustes), null, 2));
  return { archivo, out };
}

async function correrWan2gp(op: OpcionesGenerar, tipo: TipoCorrida, lote?: AjustesWan2gp[]): Promise<(string | null)[]> {
  const { instalacion: i, dirCorrida, signal } = op;
  const inicio = Date.now();
  const { archivo, out } = await prepararCorrida(op, lote);

  let esperando = false;
  function avisarEspera(quien: string) {
    esperando = true;
    op.log?.(`Esperando la GPU (la usa ${quien})`);
    op.alAvanzar?.({ fase: "esperando", avance: 0.01, quien: nombreDueno(quien) });
  }
  function alTenerTurno() {
    esperando = false;
    op.alAvanzar?.({ fase: "cargando", avance: FASES.cargando[0] });
  }
  const propio = op.candadoTomado === true;
  const conGpuSolo = !propio && (op.gpuSolo ?? existsSync(GPU_SOLO_BIN));
  const candado = conGpuSolo || propio ? null : await tomarGpu("wan2gp", { esperar: true, signal, alEsperar: avisarEspera });
  if (candado && esperando) alTenerTurno();
  // Sin gpu-solo (la app de escritorio): Ollama y el servidor de imágenes de MPT dejan la memoria a Wan.
  if (!conGpuSolo && !propio) await pausarParaWan(op.log).catch(() => []);
  try {
    if (signal?.aborted) throw new Error("Cancelado");
    const hijo = lanzar(i, ["--process", archivo, "--output-dir", out], conGpuSolo, op.ajustes.sliding_window_size ? APARTE_LARGO_GB : undefined);
    anotarProceso(hijo, "Wan2GP");
    const lector = crearLectorAvance();
    let modeloCargado = false;
    let quietoMs = 0;
    const salida = juntarSalida(hijo, (t) => {
      quietoMs = 0;
      const quien = conGpuSolo ? t.match(/gpu-lock: GPU ocupada por: (.*)\. Esperando/)?.[1] : undefined;
      if (quien !== undefined) avisarEspera(quien);
      else if (esperando) empezarTurno();
      for (const e of lector(t)) {
        if (e.fase !== "cargando") modeloCargado = true;
        op.alAvanzar?.(e);
      }
    });
    const ckpts = path.join(i.dir, "ckpts");
    let base = tamanoCarpeta(ckpts);
    function empezarTurno() {
      // Lo que bajó otro trabajo durante la espera no es de éste.
      base = tamanoCarpeta(ckpts);
      alTenerTurno();
    }
    function medirDescarga() {
      if (modeloCargado || esperando) return;
      const bajado = tamanoCarpeta(ckpts) - base;
      if (bajado > 0) op.alAvanzar?.({ fase: "descargando", bytes: bajado, avance: 0.02 });
    }
    const medidor = setInterval(medirDescarga, 2000);
    const cancelar = () => matarWan2gp(hijo, i, conGpuSolo);
    signal?.addEventListener("abort", cancelar, { once: true });
    let vigilante: ReturnType<typeof setInterval> | undefined;
    try {
      return await new Promise<(string | null)[]>((ok, mal) => {
        const limite = limiteSinSenales();
        const cada = Math.min(limite / 4, 15_000);
        let huella = "";
        let cerrado = false;
        let colgado: Wan2gpColgado | undefined;
        // Suma ratos quietos en vez de comparar horas: si la PC se suspende, ese tiempo no cuenta.
        function vigilar() {
          if (esperando) {
            if (!tieneElTurno(hijo.pid)) return;
            empezarTurno();
          }
          const ahora = huellaActividad(hijo.pid, ckpts);
          quietoMs = ahora === huella ? quietoMs + cada : 0;
          huella = ahora;
          if (quietoMs < limite) return;
          clearInterval(vigilante);
          const error = (colgado = new Wan2gpColgado(limite, salida()));
          op.log?.(`Wan2GP lleva ${Math.round(limite / 60_000)} min sin señales: se cierra`);
          matarWan2gp(hijo, i, conGpuSolo);
          // Si ni así se cierra, la fila no se queda esperándolo.
          setTimeout(() => {
            if (cerrado) return;
            matarArbol(hijo, { graciaMs: 0 });
            mal(error);
          }, GRACIA_COLGADO_MS).unref();
        }
        vigilante = setInterval(vigilar, cada);
        hijo.on("error", (e) => mal(new Error(`No arrancó Wan2GP (${i.python}): ${e.message}`)));
        function alCerrar(codigo: number | null, senal: NodeJS.Signals | null) {
          cerrado = true;
          void fs.writeFile(path.join(dirCorrida, "wgp.log"), salida()).catch(() => {});
          if (colgado) return mal(colgado);
          try {
            ok(resultadoDe({ codigo, senal, salida: salida(), out, inicio, tipo, lote, cancelado: !!signal?.aborted }));
          } catch (e) {
            mal(e);
          }
        }
        hijo.on("close", alCerrar);
      });
    } finally {
      clearInterval(medidor);
      clearInterval(vigilante);
      signal?.removeEventListener("abort", cancelar);
    }
  } finally {
    candado?.liberar();
    if (!conGpuSolo && !propio) reanudarLuego();
  }
}
