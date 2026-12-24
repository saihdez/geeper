/**
 * Voces de estudio (motor `wan2gp`): modelos de voz más naturales que Kokoro, que corren en Wan2GP con la
 * tarjeta de video. Todos con licencia que permite uso comercial (fichas de Hugging Face, 2026-12-14):
 *
 * - **ZONOS3 Mini** (Apache-2.0, Zyphra): 27 voces listas en 43 idiomas, con emociones. Una voz lista se
 *   guarda como `zonos3:<voz>` (en español: Ximena y Rodrigo).
 * - **Chatterbox multilingüe** (MIT, Resemble AI) y **Qwen3-TTS Base** (Apache-2.0): dicen el guion con
 *   una voz de tu biblioteca (diseñada o la tuya), clonando su muestra: `chatterbox:<id>` y `qwen3:<id>`.
 *   Es la misma voz que con VoxCPM2, dicha por otro modelo (cada uno tiene su forma de actuar).
 *
 * La velocidad del proyecto se aplica después con `atempo` (conserva el tono), como con VoxCPM2.
 * El catálogo y los ajustes son funciones puras; sintetizar usa la GPU por la cola de Wan2GP.
 */
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { controlesZonos, leerAjustes, type AjustesVoz } from "./ajustes-voz";
import type { Contexto } from "./pasos";
import { correr } from "./proceso";
import { dirDatos, FFMPEG } from "./rutas";
import { dirVoces, idDeVoz, leerVoz, type VozGuardada } from "./voces";
import { audiosDe, generarAudio, generarAudiosLote, instalacionWan2gp, Wan2gpColgado, type AjustesWan2gp, type Avance } from "./wan2gp";

export const MOTORES_ESTUDIO = {
  zonos3: { nombre: "ZONOS3", modelType: "zonos3_mini", licencia: "Apache-2.0 (Zyphra/ZONOS3-Mini); generado con WanGP", clona: false },
  chatterbox: { nombre: "Chatterbox", modelType: "chatterbox", licencia: "MIT (ResembleAI/chatterbox, multilingüe); generado con WanGP", clona: true },
  qwen3: { nombre: "Qwen3-TTS", modelType: "qwen3_tts_base", licencia: "Apache-2.0 (Qwen/Qwen3-TTS-12Hz-1.7B-Base); generado con WanGP", clona: true },
  indextts: { nombre: "IndexTTS 2.5", modelType: "index_tts25", licencia: "uso personal: IndexTTS 2.5 (bilibili, licencia propia); generado con WanGP", clona: true },
  fish: { nombre: "Fish Audio Drama 3", modelType: "fish_drama3", licencia: "uso personal: Fish Audio (licencia de investigación, no comercial); generado con WanGP", clona: true },
  omnivoice: { nombre: "OmniVoice", modelType: "omnivoice", licencia: "uso personal: OmniVoice (licencia sin revisar); generado con WanGP", clona: true },
  moss: { nombre: "MOSS-TTS 1.5", modelType: "moss_tts_v1_5", licencia: "Apache-2.0 (OpenMOSS/MOSS-TTS v1.5); generado con WanGP", clona: true },
} as const;
export type MotorEstudio = keyof typeof MOTORES_ESTUDIO;

export const CATEGORIAS_VOZ = {
  narrar: "Para narrar: clara y pareja",
  actuar: "Con emoción y actuación",
  fiel: "Lo más parecida a tu muestra",
} as const;
export type CategoriaVoz = keyof typeof CATEGORIAS_VOZ;

/**
 * Los motores que dicen una voz de la biblioteca, con lo que gana cada uno (para elegir): por categoría y,
 * dentro de cada una, del más rápido al más lento (por el tamaño de cada modelo; sin medir en la tarjeta).
 */
export const CLONADORES: { motor: Exclude<MotorEstudio, "zonos3">; categoria: CategoriaVoz; detalle: string; idiomas?: readonly string[] }[] = [
  { motor: "omnivoice", categoria: "narrar", detalle: "clara y pareja" },
  { motor: "moss", categoria: "narrar", detalle: "tranquila, para narrar" },
  { motor: "chatterbox", categoria: "actuar", detalle: "más expresiva" },
  { motor: "indextts", categoria: "actuar", detalle: "la más natural, con emociones", idiomas: ["es", "en"] },
  { motor: "fish", categoria: "actuar", detalle: "la más actuada, como de doblaje" },
  { motor: "qwen3", categoria: "fiel", detalle: "más fiel a la muestra" },
];

/** Los clonadores que hablan `idioma` (IndexTTS 2.5 sólo dice español, inglés, chino, japonés y árabe). */
export const clonadoresPara = (idioma: string) => CLONADORES.filter((c) => !c.idiomas || c.idiomas.includes(idioma.slice(0, 2)));

export interface VozEstudio { voz: string; nombre: string; detalle: string }

/** Las voces listas de ZONOS3 por idioma de Geeper (las claves son las de Wan2GP). */
export const VOCES_ZONOS: Record<string, VozEstudio[]> = {
  es: [
    { voz: "Ximena_es_F_1", nombre: "Ximena", detalle: "Mujer, español" },
    { voz: "Rodrigo_es_M_1", nombre: "Rodrigo", detalle: "Hombre, español" },
  ],
  pt: [
    { voz: "Leonor_pt_F_1", nombre: "Leonor", detalle: "Mujer, portugués" },
    { voz: "Thiago_pt_M_1", nombre: "Thiago", detalle: "Hombre, portugués" },
  ],
  fr: [{ voz: "Gaspard_fr_M_1", nombre: "Gaspard", detalle: "Hombre, francés" }],
  it: [
    { voz: "Ginevra_it_F_1", nombre: "Ginevra", detalle: "Mujer, italiano" },
    { voz: "Lorenzo_it_M_1", nombre: "Lorenzo", detalle: "Hombre, italiano" },
  ],
  en: [
    { voz: "Savannah_en-American_F_1", nombre: "Savannah", detalle: "Mujer, inglés de Estados Unidos" },
    { voz: "Wyatt_en-American_M_1", nombre: "Wyatt", detalle: "Hombre, inglés de Estados Unidos" },
    { voz: "Imogen_en-British_F_1", nombre: "Imogen", detalle: "Mujer, inglés británico" },
    { voz: "Rupert_en-British_M_1", nombre: "Rupert", detalle: "Hombre, inglés británico" },
    { voz: "Thaddeus_en-announcervoice_M_1", nombre: "Thaddeus", detalle: "Hombre, voz de locutor" },
    { voz: "Jett_en-energetic_M_1", nombre: "Jett", detalle: "Hombre, con mucha energía" },
  ],
};

/** Estilos listos sobre esas voces: la misma persona con otra forma de hablar (los ajustes, en ajustes-voz.ts). */
const ESTILOS_ZONOS: Record<string, VozEstudio[]> = {
  es: [
    { voz: "Ximena_es_F_1~a1r-1c-1", nombre: "Ximena cálida", detalle: "Cercana, para contar y explicar" },
    { voz: "Ximena_es_F_1~e1l-1c1", nombre: "Ximena locutora", detalle: "Clara y segura, para anuncios" },
    { voz: "Ximena_es_F_1~a2e1l1", nombre: "Ximena alegre", detalle: "Con chispa, para redes" },
    { voz: "Ximena_es_F_1~a-2r-1c-1", nombre: "Ximena serena", detalle: "Tranquila, para relajar" },
    { voz: "Ximena_es_F_1~a1l1d-2", nombre: "Ximena joven", detalle: "Fresca y conversada" },
    { voz: "Rodrigo_es_M_1~a-1r-1l-1t-1", nombre: "Rodrigo documental", detalle: "Pausado, para narrar historias" },
    { voz: "Rodrigo_es_M_1~e1c2", nombre: "Rodrigo locutor", detalle: "Firme, para anuncios" },
    { voz: "Rodrigo_es_M_1~a1l2", nombre: "Rodrigo amigable", detalle: "Como en una charla" },
    { voz: "Rodrigo_es_M_1~r-1e-1t-2", nombre: "Rodrigo de radio", detalle: "Grave y cercano, de noche" },
    { voz: "Rodrigo_es_M_1~t-1d2", nombre: "Rodrigo maduro", detalle: "Mayor, con experiencia" },
  ],
};

/** Todas las voces de estudio listas de un idioma: las de ZONOS3 y sus estilos. */
export const vocesDeEstudio = (idioma: string): VozEstudio[] => [...(VOCES_ZONOS[idioma] ?? []), ...(ESTILOS_ZONOS[idioma] ?? [])];

/** El idioma de Geeper de una voz lista de ZONOS3 (sin sus ajustes). */
export const idiomaDeZonos = (voz: string) => Object.keys(VOCES_ZONOS).find((i) => VOCES_ZONOS[i]!.some((x) => x.voz === voz));

/** El idioma de ZONOS3 (lectura de números y fechas) para el de Geeper. */
const IDIOMA_ZONOS: Record<string, string> = { es: "es", en: "en_us", pt: "pt_br", fr: "fr_fr", it: "it", de: "de" };
/** Chatterbox usa el código de dos letras; Qwen3-TTS, el nombre del idioma en inglés. */
const IDIOMA_QWEN3: Record<string, string> = { es: "spanish", en: "english", pt: "portuguese", fr: "french", it: "italian", de: "german" };
/** IndexTTS 2.5: su código de idioma. MOSS-TTS: el nombre en inglés. */
const IDIOMA_INDEX: Record<string, string> = { es: "ES", en: "EN" };
const IDIOMA_MOSS: Record<string, string> = { es: "Spanish", en: "English", pt: "Portuguese", fr: "French", it: "Italian", de: "German" };

export interface VozElegida { motor: MotorEstudio; voz: string; ajustes?: AjustesVoz }

/** «zonos3:Ximena_es_F_1~a1» → { motor, voz, ajustes } (función pura). */
export function leerVozEstudio(v: string): VozElegida {
  const [motor, ...resto] = v.split(":");
  const voz = resto.join(":");
  if (!(motor! in MOTORES_ESTUDIO) || !voz) throw new Error(`Voz de estudio inválida: «${v}»`);
  if (motor === "zonos3") {
    const leida = leerAjustes(voz);
    if (!idiomaDeZonos(leida.voz)) throw new Error(`ZONOS3 no tiene la voz «${leida.voz}»`);
    return { motor, ...leida };
  }
  if (!/^[a-z0-9-]+$/.test(voz)) throw new Error("Voz de la biblioteca inválida");
  return { motor: motor as MotorEstudio, voz };
}

export const licenciaVozEstudio = (v: string) => MOTORES_ESTUDIO[leerVozEstudio(v).motor].licencia;

/** Los ajustes de Wan2GP para decir `texto` (función pura). `referencia`: la muestra si la voz se clona. */
export function ajustesVozEstudio(v: string, texto: string, idioma: string, semilla: number, referencia?: { audio: string; texto: string }): AjustesWan2gp {
  const { motor, voz, ajustes } = leerVozEstudio(v);
  const m = MOTORES_ESTUDIO[motor];
  const base = { model_type: m.modelType, prompt: texto.trim(), seed: semilla };
  if (motor === "zonos3") {
    // De fábrica corta a los 60 s: un texto largo pide más (el tope del modelo es 600).
    const segundos = Math.min(600, Math.max(60, Math.ceil(base.prompt.length / 8)));
    return { ...base, duration_seconds: segundos, audio_prompt_type: "", alt_prompt: controlesZonos(ajustes ?? {}), custom_settings: { voice: voz, language: IDIOMA_ZONOS[idioma] ?? "en_us", speaking_rate: "auto" } };
  }
  if (!referencia) throw new Error(`${m.nombre} necesita la muestra de la voz`);
  const clon = { audio_prompt_type: "A", audio_guide: referencia.audio };
  const corto = idioma.slice(0, 2);
  switch (motor) {
    case "chatterbox":
      return { ...base, ...clon, model_mode: corto };
    case "indextts":
      if (!IDIOMA_INDEX[corto]) throw new Error("IndexTTS 2.5 sólo dice español o inglés");
      // Sin instrucción de emoción: copia la de la muestra.
      return { ...base, ...clon, model_mode: IDIOMA_INDEX[corto], alt_prompt: "" };
    case "fish":
      // alt_prompt: lo que dice la muestra (mejora mucho el parecido).
      return { ...base, ...clon, alt_prompt: referencia.texto };
    case "omnivoice":
      return { ...base, ...clon, model_mode: IDIOMA_QWEN3[corto] ?? "auto", alt_prompt: referencia.texto };
    case "moss":
      // En MOSS-TTS, alt_prompt es el idioma en que se habla.
      return { ...base, ...clon, alt_prompt: IDIOMA_MOSS[corto] ?? "" };
    default:
      return { ...base, ...clon, model_mode: IDIOMA_QWEN3[corto] ?? "auto", alt_prompt: referencia.texto };
  }
}

const dirCorridas = () => path.join(dirDatos(), "voces", "_estudio");
/** Dónde queda una frase ya dicha con todas las demás (una sola carga del modelo). */
const rutaAdelantada = (v: string, texto: string, idioma: string) =>
  path.join(dirCorridas(), "adelantadas", `${createHash("sha256").update(JSON.stringify([v, texto, idioma])).digest("hex").slice(0, 24)}.wav`);

async function referenciaDe(v: string) {
  const { motor, voz } = leerVozEstudio(v);
  if (!MOTORES_ESTUDIO[motor].clona) return undefined;
  const g = await leerVoz(voz);
  return { audio: g.referencia, texto: g.texto };
}

const semillaDe = (texto: string) => Number.parseInt(createHash("sha256").update(texto).digest("hex").slice(0, 7), 16);

/** Pasa el audio crudo a mono 48 kHz con la velocidad del proyecto (atempo conserva el tono). */
async function terminar(crudo: string, velocidad: number, salida: string) {
  const filtro = Math.abs(velocidad - 1) > 1e-3 ? ["-af", `atempo=${velocidad}`] : [];
  await correr(FFMPEG, ["-hide_banner", "-nostdin", "-y", "-i", crudo, ...filtro, "-ac", "1", "-ar", "48000", salida]);
}

/**
 * Dice las frases de varias escenas en una sola carga del modelo y las deja guardadas para
 * `sintetizarEstudio` (como `adelantarVoxcpm`). Las que fallan se dicen después, una por una.
 */
export async function adelantarEstudio(ctx: Contexto & { signal?: AbortSignal; alAvanzar?: (a: Avance) => void }, textos: readonly string[], v: string, idioma: string): Promise<{ dichas: number; fallidas: number }> {
  const frases = [...new Set(textos.map((t) => t.trim()).filter(Boolean))].filter((t) => !existsSync(rutaAdelantada(v, t, idioma)));
  if (frases.length < 2) return { dichas: 0, fallidas: 0 };
  const referencia = await referenciaDe(v);
  const usadas = new Set<number>();
  const ajustes = frases.map((t) => {
    let s = semillaDe(t);
    while (usadas.has(s)) s++;
    usadas.add(s);
    return ajustesVozEstudio(v, t, idioma, s, referencia);
  });
  const corrida = path.join(dirCorridas(), "corridas", new Date().toISOString().replace(/[:.]/g, "-"));
  ctx.log(`Voz de ${frases.length} escenas con ${MOTORES_ESTUDIO[leerVozEstudio(v).motor].nombre} (una sola carga del modelo).`);
  const rutas = await generarAudiosLote({ instalacion: instalacionWan2gp(), ajustes, dirCorrida: corrida, signal: ctx.signal, log: ctx.log, alAvanzar: ctx.alAvanzar }).catch((e: unknown) => {
    if (ctx.signal?.aborted || e instanceof Wan2gpColgado) throw e;
    ctx.log(`No salió la voz de todas juntas (${e instanceof Error ? e.message.split("\n")[0] : e}): se dicen escena por escena.`);
    return frases.map(() => null);
  });
  let dichas = 0;
  for (const [i, t] of frases.entries()) {
    const r = rutas[i];
    if (!r) continue;
    const final = rutaAdelantada(v, t, idioma);
    await fs.mkdir(path.dirname(final), { recursive: true });
    await fs.copyFile(r, final);
    dichas++;
  }
  await fs.rm(corrida, { recursive: true, force: true }).catch(() => {});
  return { dichas, fallidas: frases.length - dichas };
}

/** Dice `texto` con una voz de estudio y deja un WAV mono de 48 kHz en `salida` (usa la GPU). */
export async function sintetizarEstudio(ctx: Contexto & { signal?: AbortSignal; alAvanzar?: (a: Avance) => void }, texto: string, v: string, velocidad: number, idioma: string, salida: string): Promise<void> {
  const adelantada = rutaAdelantada(v, texto.trim(), idioma);
  if (existsSync(adelantada)) {
    ctx.log("Voz: ya estaba dicha junto con las otras escenas (una sola carga del modelo).");
    await terminar(adelantada, velocidad, salida);
    await fs.rm(adelantada, { force: true });
    return;
  }
  const corrida = path.join(dirCorridas(), "corridas", new Date().toISOString().replace(/[:.]/g, "-"));
  const ajustes = ajustesVozEstudio(v, texto, idioma, semillaDe(texto), await referenciaDe(v));
  ctx.log(`Voz con ${MOTORES_ESTUDIO[leerVozEstudio(v).motor].nombre} (tarjeta de video).`);
  try {
    const crudo = await generarAudio({ instalacion: instalacionWan2gp(), ajustes, dirCorrida: corrida, signal: ctx.signal, log: ctx.log, alAvanzar: ctx.alAvanzar });
    await terminar(crudo, velocidad, salida);
  } finally {
    await fs.rm(corrida, { recursive: true, force: true }).catch(() => {});
  }
}

/** Lo que dice la muestra de una voz, en su idioma. */
const MUESTRA: Record<string, string> = {
  es: "Hola, ésta es mi voz. Así sonaría la narración de tus videos: clara, cercana y con buen ritmo.",
  en: "Hi, this is my voice. This is how your videos would sound: clear, friendly and with a good pace.",
  pt: "Olá, esta é a minha voz. É assim que os seus vídeos soariam: claros, próximos e com um bom ritmo.",
  fr: "Bonjour, voici ma voix. Voilà comment sonneraient vos vidéos : claires, proches et bien rythmées.",
  it: "Ciao, questa è la mia voce. Ecco come suonerebbero i tuoi video: chiari, vicini e con un buon ritmo.",
};

/** Dónde queda la muestra de una voz de estudio (se crea con el trabajo `voz.muestra`). */
export const rutaMuestraEstudio = (v: string, idioma: string) =>
  path.join(dirCorridas(), "muestras", `${createHash("sha256").update(`${v}|${idioma}`).digest("hex").slice(0, 16)}.wav`);

/**
 * Crea las muestras que faltan de las voces listas de un idioma, todas en una sola carga del modelo (usa la
 * GPU; trabajo `voz.muestras`). Con `voz`, sólo la de ésa. `alContar` avisa cada vez que sale una. Devuelve cuántas quedaron.
 */
export async function crearMuestrasEstudio(ctx: Contexto & { signal?: AbortSignal; alAvanzar?: (a: Avance) => void; alContar?: (hechas: number, total: number) => void }, idioma: string, voz?: string): Promise<{ hechas: number; faltan: number }> {
  const voces = (voz ? [voz] : vocesDeEstudio(idioma).map((x) => `zonos3:${x.voz}`)).filter((v) => !existsSync(rutaMuestraEstudio(v, idioma)));
  if (!voces.length) return { hechas: 0, faltan: 0 };
  const texto = MUESTRA[idioma] ?? MUESTRA.es!;
  const ajustes = voces.map((v, i) => ajustesVozEstudio(v, texto, idioma, 1000 + i));
  const corrida = path.join(dirCorridas(), "corridas", new Date().toISOString().replace(/[:.]/g, "-"));
  ctx.log(`Muestras de ${voces.length} voces de estudio (una sola carga de ZONOS3).`);
  let vistas = 0;
  const contador = setInterval(() => {
    const n = audiosDe(corrida).length;
    if (n > vistas) ctx.alContar?.((vistas = n), voces.length);
  }, 1000);
  try {
    const rutas = await generarAudiosLote({ instalacion: instalacionWan2gp(), ajustes, dirCorrida: corrida, signal: ctx.signal, log: ctx.log, alAvanzar: ctx.alAvanzar });
    let hechas = 0;
    for (const [i, v] of voces.entries()) {
      const r = rutas[i];
      if (!r) continue;
      const ruta = rutaMuestraEstudio(v, idioma);
      await fs.mkdir(path.dirname(ruta), { recursive: true });
      await terminar(r, 1, `${ruta}.tmp.wav`);
      await fs.rename(`${ruta}.tmp.wav`, ruta);
      hechas++;
    }
    return { hechas, faltan: voces.length - hechas };
  } finally {
    clearInterval(contador);
    await fs.rm(corrida, { recursive: true, force: true }).catch(() => {});
  }
}

/** Guarda en «Tus voces» una voz de estudio con sus ajustes. Su muestra, ya escuchada, queda de referencia para los videos. */
export async function guardarVozEstudio(v: string, nombre: string): Promise<VozGuardada> {
  const { motor, voz } = leerVozEstudio(v);
  const idioma = motor === "zonos3" ? idiomaDeZonos(voz) : undefined;
  if (!idioma) throw new Error("Esa voz no se puede ajustar.");
  const muestra = rutaMuestraEstudio(v, idioma);
  if (!existsSync(muestra)) throw new Error("Escucha la voz antes de guardarla.");
  const base = VOCES_ZONOS[idioma]!.find((x) => x.voz === voz)!.nombre;
  const nueva: VozGuardada = {
    id: idDeVoz(nombre), nombre: nombre.trim(), descripcion: `${base}, ajustada a tu gusto`, texto: MUESTRA[idioma]!,
    creada: new Date().toISOString(), licencia: licenciaVozEstudio(v), estudio: v,
  };
  const dir = path.join(dirVoces(), nueva.id);
  await fs.mkdir(dir, { recursive: true });
  await fs.copyFile(muestra, path.join(dir, "referencia.wav"));
  await fs.writeFile(path.join(dir, "voz.json"), JSON.stringify(nueva, null, 2));
  return nueva;
}
