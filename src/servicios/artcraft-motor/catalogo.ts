/**
 * Lo que Geeper le ofrece a ArtCraft para generar: los modelos que ya corren en esta PC con Wan2GP, y cómo
 * se traduce cada pedido suyo a los ajustes de Wan2GP.
 *
 * Cada pantalla de ArtCraft arranca con un modelo elegido por un id fijo de su nube (`nano_banana_pro` para
 * crear imágenes, `gpt_image_1p5` en el lienzo y la escena 3D, `seedance_2p0` en video…), y las de editar
 * sólo muestran modelos de su lista interna. Por eso esos ids van encendidos y los atiende esta PC: así todo
 * funciona al abrir, sin elegir nada. El nombre del selector («Nano Banana Pro») viene dentro del programa y
 * no se puede cambiar; el nombre completo (`full_name`), que ArtCraft muestra en su cola de tareas y en el
 * historial, sí viene de aquí y dice el motor de verdad. Los demás modelos de nube se listan apagados (si
 * no vinieran en la respuesta, ArtCraft los mostraría igual), y un id que no esté en ninguna lista se
 * atiende igual con el motor de esta PC: aquí nada sale a internet.
 *
 * Sólo se ofrece un modelo cuando sus pesos ya están en el disco: pedir uno que falta bajaría decenas de GB
 * sin que la persona lo hubiera pedido.
 */
import { composicionPublicitaria } from "@/lib/marketing/especialidades";
import { existsSync } from "node:fs";
import { z } from "zod";
import { LORA_RETOQUE, MODELO_RETOQUE, MODELO_RETRATO } from "@/lib/avatares";
import { efectosLibres } from "@/lib/audio-libre";
import { buscarSonidos } from "@/lib/sonidos-palabras";
import { listoFoto3d } from "@/servicios/foto3d";
import { MODELO_MUSICA } from "../musica-ia";
import { PYTHON_VOZ } from "@/lib/rutas";
import { leerVozEstudio, MOTORES_ESTUDIO } from "@/lib/voces-estudio";
import type { Formato } from "@/lib/esquema";
import { FORMAS_AMPLIAR } from "@/lib/acciones-foto";
import type { PedidoFoto3d } from "@/lib/foto3d-catalogo";
import { ajustesWan2gp, estadoModelos, faltaEnInstalacion, instalacionWan2gp, modeloPlano, MODELOS_PLANO, type AjustesWan2gp, type ModeloPlano } from "@/lib/wan2gp";

/** Los que eligen solas las pantallas de crear, editar, lienzo y escena 3D (ArtCraft 0.41.1, `defaultModelForPage.ts`). */
export const IDS_IMAGEN = ["nano_banana_pro", "gpt_image_1p5"] as const;
/** La pantalla de ángulos: el que elige sola y el que lleva el nombre del modelo que corre aquí. */
export const IDS_ANGULOS = ["flux_2_lora_angles", "qwen_edit_2511_angles"] as const;
/** El que elige sola la pantalla de video: aquí, el modelo local más rápido que haya. */
export const ID_VIDEO = "seedance_2p0";

/**
 * id en ArtCraft → modelo de plano de Geeper (wan2gp.ts). El nombre es corto porque su selector lo corta a
 * unas 27 letras; que corre en esta PC lo dice el renglón de abajo.
 */
export const VIDEO_LOCAL: Record<string, { plano: string; nombre: string; detalle: string; corto: string }> = {
  wan_2p2_rapido_local: { plano: "rapido", nombre: "Wan 2.2 rápido", detalle: "Corre en tu tarjeta, gratis. Unos 2 minutos por video de 5 segundos.", corto: "En tu PC · unos 2 min" },
  wan_2p2_calidad_local: { plano: "ti2v", nombre: "Wan 2.2 calidad", detalle: "Corre en tu tarjeta, gratis. Más detalle; unos 8 minutos por video de 5 segundos.", corto: "En tu PC · unos 8 min" },
  wan_2p2_i2v_local: { plano: "i2v", nombre: "Wan 2.2 desde imagen (14B)", detalle: "Corre en tu tarjeta, gratis. Anima una imagen con mejor movimiento; necesita la imagen de inicio.", corto: "En tu PC · necesita imagen" },
};

/** Los modelos de nube de la lista fija de ArtCraft 0.41.1 (y los demás ids que conoce): van apagados. */
const IMAGEN_DE_NUBE = [
  "grok_imagine_image", "grok_imagine_image_q", "midjourney", "midjourney_7", "midjourney_7_niji", "midjourney_8", "flux_pro_1p1_ultra",
  "flux_pro_1p1", "flux_1_dev", "flux_1_schnell", "nano_banana", "nano_banana_2", "nano_banana_pro", "gpt_image_1", "gpt_image_1p5",
  "gpt_image_2", "gpt_image_2p5_flare", "gpt_image_2p5_sunburst", "seedream_4", "seedream_4p5", "seedream_5_lite", "seedream_5p0_pro",
  "seedream_5p0_pro_u", "flux_2_lora_angles", "qwen_edit_2511_angles", "flux_pro_kontext_max", "flux_pro_1", "flux_dev_juggernaut", "recraft_3",
];
const VIDEO_DE_NUBE = [
  "grok_video", "grok_imagine_video", "grok_imagine_video_1p5", "flux_3", "flux_3_draft", "kling_1p6_pro", "kling_2p1_pro", "kling_2p1_master",
  "kling_2p5_turbo_pro", "kling_2p6_pro", "kling_3p0_standard", "kling_3p0_pro", "happy_horse_1p0", "wan_3p0", "wan_3p0_prime", "minimax_h3",
  "seedance_1p0_lite", "seedance_1p5_pro", "seedance_2p0", "seedance_2p0_fast", "seedance_2p5_preview", "seedance_2p5", "seedance_2p5_u",
  "sora_2", "sora_2_pro", "veo_2", "veo_3", "veo_3_fast", "veo_3p1", "veo_3p1_fast", "veo_3p1_lite", "vidu_q3", "vidu_q3_turbo",
  "preview_model", "preview_model_fast", "switch_x",
];

/** En la pantalla de audio, ArtCraft deja elegir el modelo: éstos se ofrecen con el motor de esta PC. */
export const ID_MUSICA = "suno_music";
export const ID_VOZ = "seed_audio_1p0";
/** Sonidos reales de audio-libre/: se buscan con palabras, sin crear nada ni usar la tarjeta. */
export const ID_SONIDOS = "suno_sounds";
const AUDIO_DE_NUBE = ["suno_music", "suno_remix", "suno_sounds", "suno_sample", "seed_audio_1p0"];
/** La voz de Kokoro que usa Geeper por defecto (español). */
export const VOZ_KOKORO = "ef_dora";
export const SEGUNDOS_MUSICA = 60;

/** Qué hay listo en el disco para generar. */
export interface Disponibles {
  imagen: boolean;
  retoque: boolean;
  /** Por id de plano de Geeper («rapido», «ti2v», «i2v»). */
  planos: Record<string, boolean>;
  /** ACE-Step (música, por Wan2GP). */
  musica?: boolean;
  /** Kokoro (voz, por el Python de voz de Geeper). */
  voz?: boolean;
  /** De foto a 3D (ComfyUI): con colores, y sólo la forma. */
  objeto3d?: boolean;
  forma3d?: boolean;
}

const g = globalThis as unknown as { __artcraftDisponibles?: { cuando: number; valor: Disponibles } };

function disponibles3d(): Pick<Disponibles, "objeto3d" | "forma3d"> {
  const { comfyui, porBajar } = listoFoto3d();
  return { objeto3d: comfyui && porBajar.objeto === 0, forma3d: comfyui && porBajar.forma === 0 };
}

/** Mira los pesos en el disco (sin tarjeta). Se recuerda un minuto: ArtCraft pide la lista seguido. */
export function disponibles(ahora = Date.now()): Disponibles {
  const previo = g.__artcraftDisponibles;
  if (previo && ahora - previo.cuando < 60_000) return previo.valor;
  const i = instalacionWan2gp();
  let valor: Disponibles = { imagen: false, retoque: false, planos: {}, voz: existsSync(PYTHON_VOZ), ...disponibles3d() };
  if (!faltaEnInstalacion(i)) {
    const sueltos = [MODELO_RETRATO, MODELO_RETOQUE, MODELO_MUSICA].map((m) => ({ id: m, modelType: m }) as ModeloPlano);
    const e = estadoModelos(i, [...MODELOS_PLANO, ...sueltos]);
    const listo = (id: string) => e[id] === "listo";
    valor = {
      imagen: listo(MODELO_RETRATO),
      retoque: listo(MODELO_RETOQUE),
      planos: Object.fromEntries(Object.values(VIDEO_LOCAL).map((v) => [v.plano, listo(v.plano)])),
      musica: listo(MODELO_MUSICA),
      voz: valor.voz,
      objeto3d: valor.objeto3d,
      forma3d: valor.forma3d,
    };
  }
  g.__artcraftDisponibles = { cuando: ahora, valor };
  return valor;
}

/** Formatos que ofrece cada modelo de imagen, con su tamaño (múltiplos de 16, entre 1,4 y 1,7 MP). */
export const TAMANOS_IMAGEN: Record<string, string> = {
  square: "1280x1280",
  wide_sixteen_by_nine: "1600x896",
  tall_nine_by_sixteen: "896x1600",
  wide_four_by_three: "1472x1104",
  tall_three_by_four: "1104x1472",
  wide_three_by_two: "1536x1024",
  tall_two_by_three: "1024x1536",
};
/**
 * Otros nombres con que ArtCraft pide un formato y aquí no se ofrecen: van al más parecido de la lista.
 * «wide» y «tall» los manda el lienzo (y los modelos de OpenAI): apaisado y vertical, sin proporción exacta.
 */
const FORMATO_PARECIDO: Record<string, string> = {
  wide: "wide_three_by_two",
  tall: "tall_two_by_three",
  square_hd: "square",
  wide_five_by_four: "wide_four_by_three",
  tall_four_by_five: "tall_three_by_four",
  wide_twenty_one_by_nine: "wide_sixteen_by_nine",
  tall_nine_by_twenty_one: "tall_nine_by_sixteen",
};
const FORMATOS_VIDEO: Record<string, Formato> = { wide_sixteen_by_nine: "16:9", tall_nine_by_sixteen: "9:16", square: "1:1", wide: "16:9", tall: "9:16", square_hd: "1:1" };

export const MAX_TEXTO = 2000;
export const MAX_REFERENCIAS = 3;
export const MAX_IMAGENES = 4;

const apagado = (model: string) => ({ model, is_disabled: true });

/** El motor de imagen de esta PC, dicho como lo verá la persona en la cola y el historial de ArtCraft. */
const motorDeImagen = (d: Disponibles) => (d.imagen && d.retoque ? "Z-Image + Qwen Edit · en esta PC" : d.imagen ? "Z-Image · en esta PC" : "Qwen Edit · en esta PC");

/**
 * Lo que la lista interna de ArtCraft ofrece de más para ese id y aquí no existe: se deja en una sola
 * opción (una lista vacía no alcanza: ArtCraft volvería a la suya).
 */
const SOLO_UNA_OPCION: Record<string, Record<string, unknown>> = {
  nano_banana_pro: { resolution_options: ["one_k"], resolution_default: "one_k" },
  gpt_image_1p5: { quality_options: ["high"], default_quality: "high" },
};

/**
 * El formato con el que arranca cada id. ArtCraft sólo manda el formato cuando la persona lo cambió: si no
 * viene, vale éste, que es el que su pantalla está mostrando. «auto» sigue a la imagen que se edita.
 */
const formatoInicial = (model: string) => (model === "nano_banana_pro" ? "wide_sixteen_by_nine" : "auto");

export function listaImagen(d: Disponibles) {
  const models: Record<string, unknown>[] = [];
  if (d.imagen || d.retoque) {
    for (const model of IDS_IMAGEN) {
      models.push({
        model,
        model_creator: "alibaba",
        full_name: motorDeImagen(d),
        text_prompt_supported: true,
        text_prompt_max_length: MAX_TEXTO,
        negative_text_prompt_supported: false,
        image_refs_supported: d.retoque,
        image_refs_max: d.retoque ? MAX_REFERENCIAS : 0,
        has_fixed_editing_aspect_ratio: false,
        aspect_ratio_options: ["auto", ...Object.keys(TAMANOS_IMAGEN)],
        aspect_ratio_default: formatoInicial(model),
        batch_size_min: 1,
        batch_size_max: MAX_IMAGENES,
        batch_size_options: [1, 2, 4],
        batch_size_default: 1,
        is_disabled: false,
        ...SOLO_UNA_OPCION[model],
      });
    }
  }
  if (d.retoque) {
    for (const model of IDS_ANGULOS) {
      models.push({ model, model_creator: "alibaba", full_name: "Qwen Edit (otro ángulo) · en esta PC", text_prompt_supported: true, text_prompt_max_length: MAX_TEXTO, image_refs_supported: true, image_refs_max: 1, aspect_ratio_options: ["auto"], aspect_ratio_default: "auto", batch_size_min: 1, batch_size_max: 1, batch_size_options: [1], batch_size_default: 1, is_disabled: false });
    }
  }
  const encendidos = new Set(models.map((m) => m.model));
  return { success: true, models: [...models, ...IMAGEN_DE_NUBE.filter((id) => !encendidos.has(id)).map(apagado)], providers: [] };
}

/** Música con ACE-Step y voz con Kokoro; remezclar, sonidos y muestras siguen siendo de su nube. */
export function listaAudio(d: Disponibles) {
  const models: Record<string, unknown>[] = [];
  if (d.musica) {
    models.push({
      model: ID_MUSICA, model_creator: "ace_step", full_name: "ACE-Step · música en esta PC", extra_info_short: "Canción o música de fondo",
      extra_info: "Escribe de qué trata o la letra; en «estilo», el género y los instrumentos.", text_prompt_supported: true, style_prompt_supported: true,
      instrumental_toggle_supported: true, audio_references_supported: false, image_references_supported: false, is_disabled: false,
    });
  }
  if (d.voz) {
    models.push({
      model: ID_VOZ, model_creator: "kokoro", full_name: "Kokoro · voz en esta PC", extra_info_short: "Una voz que lee tu texto",
      extra_info: "Escribe lo que debe decir la voz.", text_prompt_supported: true, speed_supported: true, audio_references_supported: false,
      image_references_supported: false, is_disabled: false,
    });
  }
  models.push({
    model: ID_SONIDOS, model_creator: "geeper", full_name: "Sonidos reales · en esta PC", extra_info_short: "Puertas, animales, lluvia, golpes…",
    extra_info: "Escribe qué quieres oír en pocas palabras. Sale al instante y es libre para usar.", text_prompt_supported: true,
    audio_references_supported: false, image_references_supported: false, is_disabled: false,
  });
  const encendidos = new Set(models.map((m) => m.model));
  return { success: true, models: [...models, ...AUDIO_DE_NUBE.filter((id) => !encendidos.has(id)).map(apagado)], providers: [] };
}

/** «3D Object» de ArtCraft: con sus colores (Pixal3D) o sólo la forma (Hunyuan3D 2.1), siempre desde una imagen. */
export const ID_OBJETO3D = "hunyuan_3d_3";
export const ID_FORMA3D = "hunyuan_3d_2p1";
const OBJETOS_DE_NUBE = [
  "hunyuan_3d_2p0", "hunyuan_3d_2p1", "hunyuan_3d_3", "hunyuan_3d_3_sketch", "hunyuan_3d_3p1_pro", "hunyuan_3d_3p1_rapid", "hunyuan_3d_3p1_part",
  "hunyuan_3d_3p1_topology", "tripo3d_h3p1", "meshy_v6", "rodin_2p5_fast",
];

export function listaObjetos3d(d: Disponibles) {
  const comun = {
    model_creator: "tencent", text_prompt_supported: false, image_input_supported: true, sketch_input_supported: false, multi_view_supported: false, mesh_input_supported: false,
    polygon_types: ["triangle"], face_count_supported: false, texture_toggle_supported: false, texture_quality_supported: false, is_disabled: false,
  };
  const models: Record<string, unknown>[] = [];
  if (d.objeto3d) {
    models.push({ ...comun, model: ID_OBJETO3D, full_name: "Pixal3D · en esta PC", extra_info: "Corre en tu tarjeta, gratis. Pasa una imagen a un objeto 3D con sus colores.", extra_info_short: "En tu PC · con colores", mesh_output_types: ["normal"], pbr_supported: true, geometry_quality_supported: true });
  }
  if (d.forma3d) {
    models.push({ ...comun, model: ID_FORMA3D, full_name: "Hunyuan3D 2.1 · en esta PC", extra_info: "Corre en tu tarjeta, gratis. Sólo la forma, sin colores.", extra_info_short: "En tu PC · sólo la forma", mesh_output_types: ["geometry"], pbr_supported: false, geometry_quality_supported: false });
  }
  const encendidos = new Set(models.map((m) => m.model));
  return { success: true, models: [...models, ...OBJETOS_DE_NUBE.filter((id) => !encendidos.has(id)).map(apagado)], providers: [] };
}

/** Un pedido de «3D Object»: de él sólo cuentan la imagen de frente, si quiere colores y cuánto detalle. */
export const PedidoObjeto3d = z.object({
  model: z.string().nullish(),
  reference_image_media_tokens: z.array(z.string()).nullish(),
  front_image_media_token: z.string().nullish(),
  mesh_output_type: z.string().nullish(),
  geometry_quality: z.string().nullish(),
});

export function planDeObjeto3d(pedido: z.infer<typeof PedidoObjeto3d>, d: Disponibles): PedidoFoto3d {
  const imagen = pedido.front_image_media_token || pedido.reference_image_media_tokens?.[0];
  if (!imagen) throw new PedidoInvalido("En esta PC un objeto 3D sale de una imagen: pon una donde se vea entero.");
  const modo = pedido.model === ID_FORMA3D || pedido.mesh_output_type === "geometry" ? "forma" : "objeto";
  if (!(modo === "forma" ? d.forma3d : d.objeto3d)) throw new PedidoInvalido("El modelo que pasa imágenes a 3D todavía no está en esta PC. Úsalo una vez en Geeper → «De foto a 3D» para que se descargue.");
  return { modo, imagen, detalle: pedido.geometry_quality === "detailed" ? "alto" : "normal" };
}

/** El plano que se usa cuando ArtCraft no pide uno de los de esta PC: el más rápido que haya. */
export function planoAutomatico(d: Disponibles, conImagen: boolean): string | null {
  return ["rapido", "ti2v", ...(conImagen ? ["i2v"] : [])].find((p) => d.planos[p]) ?? null;
}

function modeloDeVideo(model: string, m: ModeloPlano, textos: { nombre: string; detalle: string; corto: string }) {
  return {
    model,
    model_creator: "alibaba",
    full_name: textos.nombre,
    extra_info: textos.detalle,
    extra_info_short: textos.corto,
    text_to_video_supported: !m.necesitaImagen,
    text_prompt_supported: true,
    text_prompt_max_length: MAX_TEXTO,
    negative_text_prompt_supported: true,
    negative_text_prompt_max_length: MAX_TEXTO,
    starting_keyframe_supported: true,
    starting_keyframe_required: m.necesitaImagen,
    ending_keyframe_supported: false,
    image_references_supported: false,
    image_references_max: 0,
    video_references_supported: false,
    video_references_max: 0,
    audio_references_supported: false,
    audio_references_max: 0,
    character_references_supported: false,
    show_generate_with_sound_toggle: false,
    aspect_ratio_options: Object.keys(FORMATOS_VIDEO),
    aspect_ratio_default: "wide_sixteen_by_nine",
    resolution_options: [m.necesitaImagen ? "four_eighty_p" : "seven_twenty_p"],
    resolution_default: m.necesitaImagen ? "four_eighty_p" : "seven_twenty_p",
    duration_seconds_min: 2,
    duration_seconds_max: m.maxSegundos,
    duration_seconds_options: [3, m.maxSegundos],
    duration_seconds_default: m.maxSegundos,
    batch_size_min: 1,
    batch_size_max: 1,
    batch_size_options: [1],
    batch_size_default: 1,
    is_disabled: false,
  };
}

export function listaVideo(d: Disponibles) {
  const models: Record<string, unknown>[] = [];
  const automatico = planoAutomatico(d, false);
  if (automatico) {
    const motor = Object.values(VIDEO_LOCAL).find((v) => v.plano === automatico)!.nombre;
    models.push(modeloDeVideo(ID_VIDEO, modeloPlano(automatico), { nombre: `${motor} · en esta PC`, detalle: `Corre en tu tarjeta, gratis, con ${motor}. Para más detalle o mejor movimiento, elige otro «Wan 2.2» de esta lista.`, corto: `En tu PC · ${motor}` }));
  }
  for (const [id, v] of Object.entries(VIDEO_LOCAL)) {
    if (d.planos[v.plano]) models.push(modeloDeVideo(id, modeloPlano(v.plano), v));
  }
  const encendidos = new Set(models.map((m) => m.model));
  return { success: true, models: [...models, ...VIDEO_DE_NUBE.filter((id) => !encendidos.has(id)).map(apagado)], providers: [] };
}

/** Generar aquí no gasta créditos: la respuesta de costo es siempre «gratis». */
export const COSTO_GRATIS = { success: true, cost_in_credits: 0, cost_in_usd_cents: 0, is_free: true, is_unlimited: true, is_rate_limited: false, has_watermark: false, failures_are_refunded: true };

const texto = z.string().trim().max(MAX_TEXTO);
const token = z.string().regex(/^m_[a-f0-9]{32}$/);

/** Lo que manda ArtCraft al generar una imagen (sólo lo que se usa aquí; lo demás se ignora). */
export const PedidoImagen = z.object({
  model: z.string(),
  prompt: texto.nullish(),
  image_media_tokens: z.array(token).max(8).nullish(),
  aspect_ratio: z.string().nullish(),
  image_batch_count: z.number().int().min(1).max(MAX_IMAGENES).nullish(),
  inpainting_mask_image_media_token: z.string().nullish(),
  adjust_horizontal_angle: z.number().nullish(),
  adjust_vertical_angle: z.number().nullish(),
  adjust_zoom: z.number().nullish(),
});
export type PedidoImagen = z.infer<typeof PedidoImagen>;

export const PedidoVideo = z.object({
  model: z.string(),
  prompt: texto.nullish(),
  negative_prompt: texto.nullish(),
  start_frame_image_media_token: token.nullish(),
  aspect_ratio: z.string().nullish(),
  duration_seconds: z.number().min(1).max(60).nullish(),
});
export type PedidoVideo = z.infer<typeof PedidoVideo>;

export const PedidoAudio = z.object({
  model: z.string(),
  prompt: texto.nullish(),
  style_prompt: texto.nullish(),
  is_instrumental: z.boolean().nullish(),
  speed: z.number().nullish(),
  audio_media_tokens: z.array(z.string()).nullish(),
  image_media_tokens: z.array(z.string()).nullish(),
});
export type PedidoAudio = z.infer<typeof PedidoAudio>;

/** Lo que guarda el trabajo de Geeper: ya validado y con todo resuelto menos las rutas de los archivos. */
export const Plan = z.discriminatedUnion("clase", [
  z.object({
    clase: z.literal("image"),
    modelo: z.string(),
    prompt: z.string(),
    /** Imágenes de referencia (tokens de medios). Con alguna, se retoca con Qwen Edit; sin ninguna, Z-Image. */
    referencias: z.array(token).max(MAX_REFERENCIAS),
    resolucion: z.string().regex(/^\d{3,4}x\d{3,4}$/),
    cantidad: z.number().int().min(1).max(MAX_IMAGENES),
    /** Cambia sólo una parte de la referencia: lo pintado (token de la máscara) o los bordes hasta otra forma. */
    zona: z.union([z.object({ mascara: token }), z.object({ forma: z.enum(FORMAS_AMPLIAR) })]).optional(),
    /** Una imagen con cada uno de estos dos modelos, para compararlos (comparar-imagenes.ts). */
    comparar: z.array(z.string()).length(2).optional(),
    /** Más nítida y grande con SeedVR2 (agrandar-foto.ts), sin instrucción. */
    agrandar: z.literal(true).optional(),
    /** La frase que Geeper escribe encima al terminar (rotulo.ts). */
    rotulo: z.object({ texto: z.string().min(1).max(200), lugar: z.enum(["lado", "abajo"]) }).optional(),
  }),
  z.object({
    clase: z.literal("video"),
    modelo: z.string(),
    plano: z.string(),
    prompt: z.string(),
    negativo: z.string().optional(),
    inicio: token.optional(),
    formato: z.enum(["9:16", "16:9", "1:1"]),
    segundos: z.number().min(1).max(10),
  }),
  z.object({
    clase: z.literal("audio"),
    modelo: z.string(),
    /** Lo que escribió la persona (de qué trata la canción, o lo que dice la voz). */
    prompt: z.string(),
    modo: z.enum(["musica", "voz", "sonido", "mejorar"]),
    /** Mejorar: la grabación (token) y qué se le hace. */
    grabacion: token.optional(),
    mejora: z.enum(["voz", "volumen"]).optional(),
    /** Sonido: cuál de audio-libre/. */
    sonido: z.string().regex(/^[a-z0-9-]+$/).optional(),
    /** Música: la letra que se canta («[Instrumental]» si no lleva voz) y el estilo, para ACE-Step. */
    letra: z.string().optional(),
    estilo: z.string().optional(),
    segundos: z.number().min(10).max(240).optional(),
    /** Voz: la velocidad de lectura (0,5 a 2). */
    velocidad: z.number().min(0.5).max(2).optional(),
    /** Voz: cuál y con qué motor (sin valor: Kokoro con `VOZ_KOKORO`, lo que pide ArtCraft). */
    voz: z.string().max(120).optional(),
    motorVoz: z.enum(["kokoro", "wan2gp", "voxcpm"]).optional(),
    idioma: z.string().regex(/^[a-z]{2}$/).optional(),
    /** Música pedida desde Geeper: cómo la quiere la persona, en sus palabras (se pasa al inglés al crearla). */
    descripcion: z.string().max(300).optional(),
    /** El nombre con el que se guarda en la biblioteca. */
    nombre: z.string().max(80).optional(),
  }),
]);
export type Plan = z.infer<typeof Plan>;

/** Un pedido que no se puede atender, con el mensaje que ve la persona en ArtCraft. */
export class PedidoInvalido extends Error {}

const proporcion = (tamano: string) => {
  const [w, h] = tamano.split("x").map(Number) as [number, number];
  return w / h;
};

/** El formato de la lista más parecido a una imagen de `ancho`×`alto` (para «auto» al retocar). */
export function tamanoParecido(ancho: number, alto: number): string {
  if (!(ancho > 0 && alto > 0)) return TAMANOS_IMAGEN.square!;
  const p = Math.log(ancho / alto);
  return Object.values(TAMANOS_IMAGEN).reduce((mejor, t) => (Math.abs(Math.log(proporcion(t)) - p) < Math.abs(Math.log(proporcion(mejor)) - p) ? t : mejor));
}

/**
 * El giro (0 a 315 grados; más de 180 es hacia la izquierda), la altura (-30 a 60) y el encuadre (0, 5 o 10:
 * abierto, medio o primer plano) que manda la pantalla de ángulos, dichos como instrucción para Qwen Edit.
 * Va en inglés: es como mejor la sigue el modelo.
 */
export function instruccionDeAngulo(o: { horizontal?: number | null; vertical?: number | null; zoom?: number | null }): string {
  const partes: string[] = [];
  let h = Math.round(o.horizontal ?? 0) % 360;
  if (h > 180) h -= 360;
  if (h < -180) h += 360;
  const v = Math.round(o.vertical ?? 0);
  const z = o.zoom ?? 0;
  if (Math.abs(h) === 180) partes.push("Move the camera behind the subject to show it from the back.");
  else if (h) partes.push(`Rotate the camera ${Math.abs(h)} degrees to the ${h > 0 ? "right" : "left"} around the subject.`);
  if (v) partes.push(`${v > 0 ? "Raise" : "Lower"} the camera ${Math.abs(v)} degrees for a ${v > 0 ? "high-angle view looking down" : "low-angle view looking up"}.`);
  if (z >= 8) partes.push("Move the camera in for a close-up.");
  else if (z >= 3) partes.push("Move the camera closer for a medium shot.");
  if (!partes.length) return "";
  return `${partes.join(" ")} Keep the same subject, clothing, place, lighting and style.`;
}

/** Tamaño de las imágenes de referencia, para elegir el formato cuando ArtCraft pide «auto». */
export type Medidas = (token: string) => { ancho?: number; alto?: number } | null;

/** El texto del pedido; con cambio de ángulo, la instrucción del giro va primero. Lanza si falta. */
function promptDeImagen(pedido: PedidoImagen, referencias: string[], giro: string, esAngulo: boolean): string {
  let prompt = pedido.prompt?.trim() ?? "";
  if (esAngulo) {
    if (!referencias.length) throw new PedidoInvalido("Para cambiar el ángulo hace falta una imagen.");
    prompt = [giro, prompt].filter(Boolean).join(" ");
    if (!prompt) throw new PedidoInvalido("Mueve el ángulo antes de generar.");
  }
  if (!prompt) throw new PedidoInvalido(referencias.length ? "Escribe qué quieres cambiarle a la imagen." : "Escribe qué imagen quieres.");
  return referencias.length || esAngulo ? prompt : composicionPublicitaria(prompt, MAX_TEXTO);
}

function exigirModeloDeImagen(conReferencias: boolean, d: Disponibles): void {
  if (conReferencias && !d.retoque) throw new PedidoInvalido("El modelo que cambia imágenes todavía no está en esta PC. Prueba sin imagen de referencia.");
  if (!conReferencias && !d.imagen) throw new PedidoInvalido("El modelo que crea imágenes todavía no está en esta PC. Ábrelo una vez desde Geeper para que se descargue.");
}

function resolucionDeImagen(pedido: PedidoImagen, referencias: string[], medidas: Medidas): string {
  const formato = pedido.aspect_ratio ?? formatoInicial(pedido.model);
  const m = referencias.length ? medidas(referencias[0]!) : null;
  const comoLaImagen = m?.ancho && m.alto ? tamanoParecido(m.ancho, m.alto) : null;
  // Con «wide» o «tall» y una imagen que ya es apaisada o vertical (el lienzo, la escena 3D), manda su forma.
  const sigueALaImagen = comoLaImagen && ((formato === "wide" && proporcion(comoLaImagen) > 1) || (formato === "tall" && proporcion(comoLaImagen) < 1));
  return (sigueALaImagen ? comoLaImagen : TAMANOS_IMAGEN[FORMATO_PARECIDO[formato] ?? formato]) ?? comoLaImagen ?? TAMANOS_IMAGEN.square!;
}

export function planDeImagen(pedido: PedidoImagen, d: Disponibles, medidas: Medidas): Plan {
  if (pedido.inpainting_mask_image_media_token) throw new PedidoInvalido("En esta PC todavía no se puede pintar la zona a cambiar. Describe el cambio con palabras.");
  const referencias = (pedido.image_media_tokens ?? []).slice(0, MAX_REFERENCIAS);
  const giro = instruccionDeAngulo({ horizontal: pedido.adjust_horizontal_angle, vertical: pedido.adjust_vertical_angle, zoom: pedido.adjust_zoom });
  const esAngulo = (IDS_ANGULOS as readonly string[]).includes(pedido.model) || !!giro;
  const prompt = promptDeImagen(pedido, referencias, giro, esAngulo);
  exigirModeloDeImagen(referencias.length > 0, d);
  const resolucion = resolucionDeImagen(pedido, referencias, medidas);
  return { clase: "image", modelo: pedido.model, prompt, referencias: esAngulo ? referencias.slice(0, 1) : referencias, resolucion, cantidad: esAngulo ? 1 : (pedido.image_batch_count ?? 1) };
}

export function planDeVideo(pedido: PedidoVideo, d: Disponibles, medidas: Medidas): Plan {
  const inicio = pedido.start_frame_image_media_token ?? undefined;
  const elegido = VIDEO_LOCAL[pedido.model]?.plano;
  const plano = elegido && d.planos[elegido] ? elegido : planoAutomatico(d, !!inicio);
  if (!plano) throw new PedidoInvalido("Los modelos de video todavía no están en esta PC. Ábrelos una vez desde Geeper para que se descarguen.");
  const m = modeloPlano(plano);
  if (m.necesitaImagen && !inicio) throw new PedidoInvalido("Este modelo anima una imagen: pon la imagen de inicio.");
  const prompt = pedido.prompt?.trim() ?? "";
  if (!prompt && !inicio) throw new PedidoInvalido("Escribe qué video quieres.");
  let formato = FORMATOS_VIDEO[pedido.aspect_ratio ?? ""];
  if (!formato) {
    const i = inicio ? medidas(inicio) : null;
    const p = i?.ancho && i.alto ? i.ancho / i.alto : 16 / 9;
    formato = p > 1.2 ? "16:9" : p < 1 / 1.2 ? "9:16" : "1:1";
  }
  return {
    clase: "video",
    modelo: pedido.model,
    plano,
    prompt: prompt || "La imagen cobra vida con un movimiento natural y suave.",
    negativo: pedido.negative_prompt?.trim() || undefined,
    inicio,
    formato,
    segundos: Math.min(Math.max(pedido.duration_seconds ?? m.maxSegundos, 1), m.maxSegundos),
  };
}

/**
 * Un pedido de audio. Con «estilo» y sin «instrumental», lo escrito es la letra que se canta; si no, es la
 * descripción de la música, que va sin voz.
 */
export function planDeAudio(pedido: PedidoAudio, d: Disponibles): Plan {
  const prompt = (pedido.prompt ?? "").trim();
  if (/^suno_(remix|sample)$/.test(pedido.model) || pedido.audio_media_tokens?.length || pedido.image_media_tokens?.length)
    throw new PedidoInvalido("Aquí la música y la voz se crean sólo con texto: todavía no se puede partir de otro audio ni de una imagen.");
  if (!prompt) throw new PedidoInvalido("Escribe qué quieres escuchar.");
  if (pedido.model === ID_SONIDOS) {
    const s = buscarSonidos(efectosLibres(), prompt)[0];
    if (!s) throw new PedidoInvalido("No hay un sonido así en esta PC. Prueba con una sola cosa, por ejemplo «puerta», «lluvia» o «aplausos».");
    return { clase: "audio", modelo: pedido.model, prompt, modo: "sonido", sonido: s.id, nombre: s.nombre };
  }
  if (pedido.model === ID_VOZ) {
    if (!d.voz) throw new PedidoInvalido("La voz todavía no está instalada en esta PC.");
    return { clase: "audio", modelo: pedido.model, prompt, modo: "voz", velocidad: Math.min(2, Math.max(0.5, pedido.speed ?? 1)) };
  }
  if (!d.musica) throw new PedidoInvalido("El modelo de música todavía no está descargado en esta PC.");
  const estilo = (pedido.style_prompt ?? "").trim();
  const conLetra = !!estilo && !pedido.is_instrumental;
  return {
    clase: "audio",
    modelo: pedido.model,
    prompt,
    modo: "musica",
    letra: conLetra ? prompt : "[Instrumental]",
    estilo: conLetra ? estilo : ["instrumental, no vocals", estilo, prompt].filter(Boolean).join(", "),
    segundos: SEGUNDOS_MUSICA,
  };
}

/** Los ajustes de Wan2GP de un plan, con las rutas de sus archivos ya resueltas. */
export function ajustesDelPlan(plan: Plan, rutas: { referencias: string[]; inicio?: string }, semilla: number): AjustesWan2gp {
  if (plan.clase === "audio") {
    if (plan.modo !== "musica") throw new Error("Sólo la música pasa por Wan2GP.");
    return { model_type: MODELO_MUSICA, prompt: plan.letra ?? "[Instrumental]", alt_prompt: plan.estilo ?? "", duration_seconds: plan.segundos ?? SEGUNDOS_MUSICA, seed: semilla };
  }
  if (plan.clase === "video") {
    return ajustesWan2gp(modeloPlano(plan.plano), { prompt: plan.prompt, formato: plan.formato, segundos: plan.segundos, imagen: rutas.inicio, negativo: plan.negativo, semilla });
  }
  if (!rutas.referencias.length) {
    return { model_type: MODELO_RETRATO, image_mode: 1, prompt: plan.prompt, resolution: plan.resolucion, batch_size: plan.cantidad, seed: semilla };
  }
  return {
    model_type: MODELO_RETOQUE,
    image_mode: 1,
    prompt: plan.prompt,
    resolution: plan.resolucion,
    video_prompt_type: "KI",
    image_refs: rutas.referencias,
    batch_size: plan.cantidad,
    activated_loras: [LORA_RETOQUE],
    loras_multipliers: "1",
    num_inference_steps: 4,
    guidance_scale: 1,
    seed: semilla,
  };
}

/** El motor que de verdad hace un plan: es el «modelo» que ArtCraft muestra en su cola y en el visor. */
export function motorDelPlan(plan: Plan): string {
  if (plan.clase === "audio") {
    if (plan.modo === "musica") return "ACE-Step";
    if (plan.modo === "sonido") return "Sonidos reales";
    if (plan.modo === "mejorar") return "Audio mejorado";
    if (plan.motorVoz === "voxcpm") return "VoxCPM2";
    if (plan.motorVoz === "wan2gp") return MOTORES_ESTUDIO[leerVozEstudio(plan.voz ?? "").motor].nombre;
    return "Kokoro";
  }
  if (plan.clase === "image" && plan.agrandar) return "SeedVR2";
  if (plan.clase === "image") return plan.referencias.length ? "Qwen Edit" : "Z-Image";
  return Object.values(VIDEO_LOCAL).find((v) => v.plano === plan.plano)?.nombre ?? "Wan 2.2";
}
