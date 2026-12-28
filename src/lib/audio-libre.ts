/**
 * Música y efectos de sonido libres que vienen con Geeper (`audio-libre/`). Dos fuentes: los sonidos reales de
 * `reales/` (puertas, animales, lluvia, cocina…), hechos con earshot (`py/sonidos_reales.py`) a partir de
 * grabaciones de dominio público; y 24 pistas en bucle y 88 efectos, CC0-1.0, sintetizados por código (sin muestras ni grabaciones de terceros). Salen de la
 * biblioteca de audio de Doory (shaongitbd/doory, `backend/data/audio/`), ver audio-libre/LEEME.md.
 * Sólo se copiaron los archivos de audio y sus datos (CC0); ningún código de Doory, que tiene otra licencia.
 *
 * Sirven para lo que antes pedía la tarjeta de video (whoosh, golpe, pop) o una carpeta de música sin
 * licencia clara: con ellos el QC comercial no bloquea por licencia.
 */
import { readFileSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { describirAsset } from "./almacen";
import { origenClip } from "./clips";
import { aplicarEdicion, registrarAsset } from "./ediciones";
import { ANIMO_ES, ANIMOS, animoSugerido, LICENCIA_LIBRE, PREFIJO_LIBRE, SIN_MUSICA } from "./animos-musica";
import { validarProyecto, type Proyecto } from "./esquema";
import { escenasEnLinea, todosLosGrupos } from "./linea";
import { correr } from "./proceso";
import { FFMPEG, RAIZ_REPO } from "./rutas";
import { normalizarSonido, sonidosNombrados, type Nombrado } from "./sonidos-palabras";

/**
 * Los mismos de efectos-sonido.ts (una prueba lo revisa). No se importan de ahí porque ese módulo trae
 * la GPU y el LLM, y el importador usa éste.
 */
export const PISTA_EFECTOS = "efectos";
export const VOLUMEN_EFECTO = 0.6;

export { ANIMOS, animoSugerido, LICENCIA_LIBRE, PREFIJO_LIBRE, SIN_MUSICA };
export const DIR_AUDIO_LIBRE = process.env.GEEPER_AUDIO_LIBRE ?? path.join(RAIZ_REPO, "audio-libre");

const Pista = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  kind: z.enum(["music", "sfx"]),
  title: z.string(),
  tags: z.array(z.string()).default([]),
  durationMs: z.number().positive(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  lufs: z.number().default(-17),
  mood: z.string().optional(),
  bpm: z.number().optional(),
  archivo: z.string().regex(/^(musica|efectos)\/[a-z0-9-]+\.ogg$/),
});
const Biblioteca = z.object({ pistas: z.array(Pista) });
const Reales = z.object({
  sonidos: z.array(z.object({
    id: z.string().regex(/^r-[a-z0-9-]+$/),
    grupo: z.string(),
    nombre: z.string(),
    en: z.string(),
    palabras: z.array(z.string()),
    oye: z.array(z.string()),
    ms: z.number().positive(),
    picoMs: z.number().min(0),
    lufs: z.number(),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    archivo: z.string().regex(/^reales\/r-[a-z0-9-]+\.ogg$/),
  })),
});
export const LICENCIA_REAL = "CC0-1.0 (hecho con earshot desde grabaciones de dominio público; github.com/Leonxlnx/earshot)";

export const GRUPOS_EFECTO = {
  transicion: "Para pasar de escena",
  golpe: "Golpes (para un título)",
  aparecer: "Para un texto que aparece",
  logro: "Logros y brillos",
  aviso: "Avisos y tecnología",
  comico: "Cómicos",
  ambiente: "Naturaleza y ambiente",
  fondo: "Ambientes de fondo",
  casa: "La casa",
  cocina: "Cocina y comida",
  oficina: "Oficina y papel",
  personas: "Personas",
  animales: "Animales",
  calle: "Calle y transporte",
  accion: "Acción, deporte y taller",
  juego: "Juegos",
} as const;
export type GrupoEfecto = keyof typeof GRUPOS_EFECTO;

/** Nombre en español y grupo de cada efecto (una prueba revisa que no falte ninguno). */
export const NOMBRES_EFECTO: Record<string, [string, GrupoEfecto]> = {
  "air-burst": ["Soplo de aire", "transicion"],
  "harp-gliss": ["Arpa mágica", "transicion"],
  "message-sent": ["Mensaje enviado (whoosh corto)", "transicion"],
  "reverse-swell": ["Crecida al revés", "transicion"],
  "riser-long": ["Subida larga (tensión)", "transicion"],
  "riser-short": ["Subida corta", "transicion"],
  "riser-tension": ["Subida de suspenso", "transicion"],
  "swipe-left": ["Deslizar a la izquierda", "transicion"],
  "swipe-quick": ["Deslizar rápido", "transicion"],
  "swipe-right": ["Deslizar a la derecha", "transicion"],
  "swoosh-down": ["Swoosh hacia abajo", "transicion"],
  "swoosh-up": ["Swoosh hacia arriba", "transicion"],
  "transition-sweep": ["Barrido de transición", "transicion"],
  "whoosh-airy": ["Whoosh suave y aireado", "transicion"],
  "whoosh-deep": ["Whoosh grave", "transicion"],
  "whoosh-fast": ["Whoosh rápido", "transicion"],
  "whoosh-soft": ["Whoosh suave", "transicion"],
  boom: ["Explosión grave", "golpe"],
  "cymbal-crash": ["Platillo", "golpe"],
  "drum-roll": ["Redoble de tambor", "golpe"],
  "hit-cinematic": ["Golpe de cine", "golpe"],
  "hit-heavy": ["Golpe fuerte", "golpe"],
  "hit-medium": ["Golpe medio", "golpe"],
  "hit-soft": ["Golpe suave", "golpe"],
  slam: ["Portazo", "golpe"],
  stomp: ["Pisotón", "golpe"],
  "stinger-brass": ["Metales dramáticos", "golpe"],
  thud: ["Golpe sordo", "golpe"],
  "balloon-pop": ["Globo que revienta", "aparecer"],
  bloop: ["Bloop", "aparecer"],
  "bubble-pop": ["Burbuja", "aparecer"],
  "camera-shutter": ["Foto (obturador)", "aparecer"],
  "click-sharp": ["Clic seco", "aparecer"],
  "click-soft": ["Clic suave", "aparecer"],
  deselect: ["Soltar", "aparecer"],
  "drop-in": ["Caer en su lugar", "aparecer"],
  "finger-snap": ["Chasquido de dedos", "aparecer"],
  "key-press": ["Tecla", "aparecer"],
  "pop-bright": ["Pop brillante", "aparecer"],
  "pop-small": ["Pop pequeño", "aparecer"],
  select: ["Elegir", "aparecer"],
  tap: ["Toque", "aparecer"],
  "toggle-off": ["Apagar interruptor", "aparecer"],
  "toggle-on": ["Encender interruptor", "aparecer"],
  typing: ["Escribir en el teclado", "aparecer"],
  "applause-clap": ["Aplauso", "logro"],
  "chime-high": ["Campanita aguda", "logro"],
  coin: ["Moneda", "logro"],
  ding: ["Ding", "logro"],
  glitter: ["Brillitos", "logro"],
  "level-up": ["Subir de nivel", "logro"],
  "magic-wand": ["Varita mágica", "logro"],
  "party-horn": ["Corneta de fiesta", "logro"],
  "power-up": ["Potenciador", "logro"],
  shimmer: ["Destello", "logro"],
  sparkle: ["Chispa", "logro"],
  success: ["Éxito", "logro"],
  twinkle: ["Estrellita", "logro"],
  beep: ["Pitido", "aviso"],
  boot: ["Encendido de computadora", "aviso"],
  "data-burst": ["Ráfaga de datos", "aviso"],
  "ding-dong": ["Timbre", "aviso"],
  "double-beep": ["Doble pitido", "aviso"],
  error: ["Error", "aviso"],
  glitch: ["Falla digital (glitch)", "aviso"],
  heartbeat: ["Latido", "aviso"],
  laser: ["Láser", "aviso"],
  "message-received": ["Mensaje recibido", "aviso"],
  "notification-bright": ["Notificación", "aviso"],
  "notification-soft": ["Notificación suave", "aviso"],
  "power-down": ["Apagado", "aviso"],
  "radar-ping": ["Radar", "aviso"],
  scan: ["Escaneo", "aviso"],
  tick: ["Tic", "aviso"],
  tock: ["Tac", "aviso"],
  warning: ["Alerta", "aviso"],
  zap: ["Chispazo eléctrico", "aviso"],
  boing: ["Boing (resorte)", "comico"],
  crumple: ["Papel arrugado", "comico"],
  downer: ["Bajón", "comico"],
  "slide-whistle-down": ["Silbato que baja", "comico"],
  "slide-whistle-up": ["Silbato que sube", "comico"],
  squeak: ["Juguete que chilla", "comico"],
  "bird-chirp": ["Pájaro", "ambiente"],
  "chime-low": ["Gong suave", "ambiente"],
  "water-drop": ["Gota de agua", "ambiente"],
  "wind-chimes": ["Campanas de viento", "ambiente"],
  "wind-gust": ["Ráfaga de viento", "ambiente"],
};

export interface SonidoLibre {
  id: string;
  tipo: "musica" | "efecto";
  nombre: string;
  /** Efectos: su grupo; música: su ánimo (clave de ANIMOS). */
  grupo: string;
  /** Nombre en inglés. */
  en: string;
  /** Para el buscador (sonidos-palabras.ts): nombre normalizado, «|» y las demás palabras. */
  busca: string;
  /** Lo que dice la voz cuando este sonido viene al caso. */
  oye: string[];
  /** Segundo en que suena más fuerte, para que caiga justo en el corte. Sin valor: no está medido. */
  pico?: number;
  lufs: number;
  licencia: string;
  segundos: number;
  bpm?: number;
  sha256: string;
  /** Relativa a DIR_AUDIO_LIBRE. */
  archivo: string;
}

let cache: { dir: string; sonidos: SonidoLibre[] } | null = null;

/** Lo que trae `audio-libre/biblioteca.json`. Si falta la carpeta (instalación vieja), lista vacía. */
export function sonidosLibres(): SonidoLibre[] {
  if (cache?.dir === DIR_AUDIO_LIBRE) return cache.sonidos;
  const leer = (nombre: string): unknown => {
    try {
      return JSON.parse(readFileSync(path.join(DIR_AUDIO_LIBRE, nombre), "utf8"));
    } catch {
      return null;
    }
  };
  const biblioteca = leer("biblioteca.json");
  if (!biblioteca) return [];
  const busca = (nombre: string, otras: string[]) => `${normalizarSonido(nombre)}|${normalizarSonido(otras.join(" "))}`;
  const seg = (ms: number) => Math.round(ms / 100) / 10;
  const sonidos = Biblioteca.parse(biblioteca).pistas.map((p): SonidoLibre => {
    const musica = p.kind === "music";
    const [nombre, grupo] = musica ? [p.title, p.mood ?? "upbeat"] : (NOMBRES_EFECTO[p.id] ?? [p.title, "aviso"]);
    return {
      id: p.id, tipo: musica ? "musica" : "efecto", nombre, en: p.title, grupo, busca: busca(nombre, [p.title, ...p.tags]), oye: [], lufs: p.lufs,
      licencia: LICENCIA_LIBRE, segundos: seg(p.durationMs), bpm: p.bpm, sha256: p.sha256, archivo: p.archivo,
    };
  });
  const reales = leer("reales.json");
  if (reales) {
    // Delante de los sintetizados: ante el mismo pedido, gana el que suena de verdad.
    sonidos.unshift(...Reales.parse(reales).sonidos.map((r): SonidoLibre => ({
      id: r.id, tipo: "efecto", nombre: r.nombre, en: r.en, grupo: r.grupo, busca: busca(r.nombre, [r.en, ...r.palabras, ...r.oye]), oye: r.oye, pico: r.picoMs / 1000, lufs: r.lufs,
      licencia: LICENCIA_REAL, segundos: seg(r.ms), sha256: r.sha256, archivo: r.archivo,
    })));
  }
  cache = { dir: DIR_AUDIO_LIBRE, sonidos };
  return sonidos;
}

export const efectosLibres = () => sonidosLibres().filter((s) => s.tipo === "efecto");
export const sonidoLibre = (id: string) => sonidosLibres().find((s) => s.id === id);
export const rutaSonidoLibre = (s: SonidoLibre) => path.join(DIR_AUDIO_LIBRE, s.archivo);

/** ¿`carpeta` pide la música libre? Devuelve el ánimo (null = cualquiera) o undefined si es una carpeta normal. */
export function animoDeCarpeta(carpeta: string | null): string | null | undefined {
  if (!carpeta?.startsWith(PREFIJO_LIBRE)) return undefined;
  const pedido = carpeta.slice(PREFIJO_LIBRE.length).trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (!pedido) return null;
  if (ANIMOS[pedido]) return pedido;
  const clave = ANIMO_ES[pedido];
  if (!clave) throw new Error(`No hay música libre «${pedido}». Ánimos: ${Object.values(ANIMOS).join(", ")}.`);
  return clave;
}

/** Pistas de música libre de un ánimo (null = todas), en orden estable. */
export function musicaLibre(animo: string | null): SonidoLibre[] {
  return sonidosLibres()
    .filter((s) => s.tipo === "musica" && (animo === null || s.grupo === animo))
    .sort((a, b) => a.id.localeCompare(b.id));
}

/** Un ambiente (lluvia, café, bosque) va debajo de la voz: más bajo que un efecto puntual. */
export const VOLUMEN_FONDO = 0.45;
export const esFondo = (s: SonidoLibre) => s.grupo === "fondo";

/**
 * Deja el sonido en los assets del proyecto y devuelve el proyecto con él registrado. Con `segundos`, dura justo
 * eso: un ambiente se repite sin que se note la unión y uno puntual se corta, los dos con entrada y salida suaves.
 */
async function traerSonido(dir: string, p: Proyecto, s: SonidoLibre, segundos = esFondo(s) ? s.segundos : undefined): Promise<{ p: Proyecto; asset: string }> {
  const ajustar = segundos !== undefined && (esFondo(s) || segundos < s.segundos);
  const id = `libre-${s.id}${ajustar ? `-${Math.round(segundos * 1000)}` : ""}`;
  const ruta = `assets/${id}.ogg`;
  await fs.mkdir(path.join(dir, "assets"), { recursive: true });
  if (ajustar) {
    const salida = Math.min(esFondo(s) ? 1.5 : 0.4, segundos / 3);
    const filtro = [
      ...(esFondo(s) ? ["aresample=48000", "aloop=loop=-1:size=2000000000", `afade=t=in:d=${Math.min(0.6, segundos / 3).toFixed(3)}`] : []),
      `atrim=0:${segundos.toFixed(3)}`, `afade=t=out:st=${(segundos - salida).toFixed(3)}:d=${salida.toFixed(3)}`,
    ];
    await correr(FFMPEG, ["-v", "error", "-y", "-i", rutaSonidoLibre(s), "-af", filtro.join(","), "-c:a", "libopus", "-b:a", "96k", path.join(dir, ruta)]);
  } else await fs.copyFile(rutaSonidoLibre(s), path.join(dir, ruta));
  const asset = await describirAsset(dir, ruta, {
    id, tipo: "audio", source: "archivo", licencia: s.licencia,
    regenerar: { efecto: s.nombre, bibliotecaLibre: s.archivo, sha256: s.sha256, ...(ajustar ? { segundos } : {}) },
  });
  return { p: registrarAsset(p, asset), asset: id };
}

/** Pone un efecto libre en la pista «efectos» en `inicio`; con `segundos`, dura eso (no guarda). */
export async function agregarEfectoLibre(dir: string, original: Proyecto, s: SonidoLibre, inicio: number, segundos?: number): Promise<Proyecto> {
  const { p, asset } = await traerSonido(dir, original, s, segundos);
  return aplicarEdicion(p, { tipo: "agregarClipLibre", pista: PISTA_EFECTOS, asset, inicio: Math.max(0, inicio), desde: 0, volumen: esFondo(s) ? VOLUMEN_FONDO : VOLUMEN_EFECTO });
}

/** Volumen de la música si el proyecto no tenía (el de los estilos va de 0,12 a 0,16). */
export const VOLUMEN_MUSICA = 0.15;

/** La canción libre que suena en el proyecto, si es una de audio-libre/. */
export function musicaLibreActual(p: Proyecto): SonidoLibre | null {
  const a = p.assets.musica;
  const id = a?.regenerar?.musicaLibre;
  if (typeof id === "string") return sonidoLibre(id) ?? null;
  return sonidosLibres().find((s) => s.tipo === "musica" && s.sha256 === a?.hash) ?? null;
}

/** Sin la música ni sus pulsos (marcadores de la canción anterior). No guarda. */
export function quitarMusica(original: Proyecto): Proyecto {
  const p = structuredClone(original);
  p.pistas = p.pistas.filter((x) => x.id !== "musica");
  delete p.assets.musica;
  p.marcadores = p.marcadores.filter((m) => m.tipo !== "pulso");
  return validarProyecto(p);
}

/**
 * Pone una canción libre como música del video (en lugar de la que hubiera), desde el principio y con el
 * volumen que ya tenía la música. No guarda.
 */
export async function ponerMusicaLibre(dir: string, original: Proyecto, s: SonidoLibre): Promise<Proyecto> {
  if (s.tipo !== "musica") throw new Error("Eso es un efecto de sonido, no una canción.");
  return ponerArchivoDeMusica(dir, original, {
    origen: rutaSonidoLibre(s),
    ruta: `assets/musica-${s.id}.ogg`,
    licencia: LICENCIA_LIBRE,
    regenerar: { musicaLibre: s.id, titulo: s.nombre, bibliotecaLibre: s.archivo, sha256: s.sha256 },
    segundos: s.segundos,
  });
}

/**
 * Pone un archivo de audio como música del video (en lugar de la que hubiera): lo copia a `ruta` dentro
 * del proyecto, desde el principio y con el volumen que ya tenía la música. No guarda.
 */
export async function ponerArchivoDeMusica(dir: string, original: Proyecto, m: { origen: string; ruta: string; licencia: string; regenerar: Record<string, unknown>; segundos: number }): Promise<Proyecto> {
  const volumen = original.pistas.find((x) => x.id === "musica")?.clips[0]?.volumen ?? VOLUMEN_MUSICA;
  await fs.mkdir(path.join(dir, "assets"), { recursive: true });
  await fs.copyFile(m.origen, path.join(dir, m.ruta));
  const asset = await describirAsset(dir, m.ruta, { id: "musica", tipo: "audio", source: "archivo", licencia: m.licencia, regenerar: m.regenerar });
  const p = structuredClone(quitarMusica(original));
  p.assets.musica = asset;
  p.pistas.push({ id: "musica", tipo: "audio", clips: [{ id: "musica-1", asset: "musica", rango: { inicio: 0, duracion: asset.duracion ?? m.segundos }, volumen }] });
  return validarProyecto(p);
}

/**
 * Una canción libre acorde al tema para un video que no tiene música, como la que llevan los videos nuevos.
 * null si ya tiene, si es un clip de una grabación o si su estilo va sin música a propósito. No guarda.
 */
export async function musicaQueFalta(dir: string, p: Proyecto, carpeta: string | null): Promise<Proyecto | null> {
  if (carpeta === SIN_MUSICA || origenClip(p) || p.pistas.some((x) => x.id === "musica" && x.clips.length)) return null;
  const s = musicaLibre(animoSugerido(`${p.tema} ${p.nombre}`))[0];
  return s ? ponerMusicaLibre(dir, p, s) : null;
}

/** Pista de los sonidos que pone «Poner sonidos solos»: se quitan juntos, sin tocar los elegidos a mano. */
export const PISTA_SONIDOS_SOLOS = "efectos-auto";
/**
 * Los que se turnan en los cambios de escena: el mismo whoosh diez veces seguidas suena a plantilla. Todos suaves, y
 * cada uno entra antes para que su momento más fuerte caiga en el corte.
 */
export const SONIDOS_CAMBIO = ["r-whoosh-cloth", "r-swipe-velvet", "r-whoosh-sweep"];
export const VOLUMEN_CAMBIO = 0.4;
/** Un pop pequeño cuando aparece un texto en pantalla. */
export const SONIDO_TEXTO = { id: "r-pop-bubble", volumen: 0.35 };
/** Lo que nombra la voz suena por debajo de ella y no más de unos segundos. */
export const VOLUMEN_NOMBRADO = 0.35;
const MAX_NOMBRADO = 4;
const MAX_FONDO_NOMBRADO = 10;

export interface MomentoSonido { id: string; inicio: number; volumen: number; segundos?: number }
export interface OpcionesSolos {
  /** Un barrido en cada cambio de escena. */
  cambios?: boolean;
  /** Las cosas que nombra la voz: `true` = todas las que encuentre; una lista = sólo esas. */
  nombrados?: boolean | readonly string[];
}

/** Las cosas que nombra la voz y tienen un sonido real («la lluvia», «un perro»). Sólo en español. */
export function nombradosEnVideo(p: Proyecto): Nombrado[] {
  if (!p.voz.idioma.toLowerCase().startsWith("es")) return [];
  try {
    return sonidosNombrados(todosLosGrupos(p).flatMap((g) => g.fichas), efectosLibres());
  } catch {
    return []; // Sin escenas no hay palabras.
  }
}

/** Cuándo suena cada sonido solo: lo que nombra la voz, los cambios de escena y los textos en pantalla, sin amontonarse. */
export function momentosSonidosSolos(p: Proyecto, { cambios = true, nombrados = true }: OpcionesSolos = {}): MomentoSonido[] {
  let escenas: { inicio: number; duracion: number }[] = [];
  try {
    escenas = escenasEnLinea(p);
  } catch {
    // Un clip de un video largo puede no tener escenas: sólo los textos.
  }
  const dichos = nombrados === false ? [] : nombradosEnVideo(p).filter((n) => nombrados === true || nombrados.includes(n.id));
  const deVoz = dichos.map((n): MomentoSonido => {
    const s = sonidoLibre(n.id)!;
    const escena = escenas.findLast((e) => e.inicio <= n.inicio + 0.05);
    const queda = escena ? escena.inicio + escena.duracion - n.inicio : MAX_NOMBRADO;
    const segundos = esFondo(s) ? Math.min(MAX_FONDO_NOMBRADO, Math.max(3, queda)) : Math.min(MAX_NOMBRADO, s.segundos);
    return { id: n.id, inicio: n.inicio, volumen: VOLUMEN_NOMBRADO, segundos: Math.round(segundos * 10) / 10 };
  });
  const disponibles = SONIDOS_CAMBIO.map(sonidoLibre).filter((s) => !!s);
  // `cae`: cuándo se oye de verdad. Un barrido empieza antes que su corte, pero lo que se nota es el corte.
  const deCambio = !cambios || !disponibles.length ? [] : escenas.slice(1).map((e, i) => {
    const s = disponibles[i % disponibles.length]!;
    return { cae: e.inicio, m: { id: s.id, inicio: Math.max(0, e.inicio - (s.pico ?? 0)), volumen: VOLUMEN_CAMBIO } };
  });
  const deTexto = p.textos.map((x) => ({ cae: x.inicio, m: { ...SONIDO_TEXTO, inicio: x.inicio } }));
  // Dos sonidos a menos de medio segundo se pisan: manda lo que nombra la voz, después el corte y al final el texto.
  const quedan: { cae: number; m: MomentoSonido }[] = [];
  for (const x of [...deVoz.map((m) => ({ cae: m.inicio, m })), ...deCambio, ...deTexto]) if (quedan.every((q) => Math.abs(q.cae - x.cae) >= 0.5)) quedan.push(x);
  return quedan.map((x) => x.m).sort((a, b) => a.inicio - b.inicio);
}

/** Sin los sonidos que puso «Poner sonidos solos». No guarda. */
export function quitarSonidosSolos(original: Proyecto): Proyecto {
  const p = structuredClone(original);
  p.pistas = p.pistas.filter((x) => x.id !== PISTA_SONIDOS_SOLOS);
  return validarProyecto(p);
}

/** Pone (o vuelve a poner) los sonidos solos. Devuelve el proyecto y cuántos puso. No guarda. */
export async function ponerSonidosSolos(dir: string, original: Proyecto, op: OpcionesSolos = {}): Promise<{ p: Proyecto; puestos: number }> {
  let p = quitarSonidosSolos(original);
  const momentos = momentosSonidosSolos(p, op);
  const traidos = new Map<string, string>();
  for (const m of momentos) {
    const clave = `${m.id} ${m.segundos ?? ""}`;
    if (!traidos.has(clave)) {
      const s = sonidoLibre(m.id);
      if (!s) throw new Error(`Falta el sonido libre «${m.id}» (audio-libre/).`);
      const r = await traerSonido(dir, p, s, m.segundos);
      p = r.p;
      traidos.set(clave, r.asset);
    }
    p = aplicarEdicion(p, { tipo: "agregarClipLibre", pista: PISTA_SONIDOS_SOLOS, asset: traidos.get(clave)!, inicio: m.inicio, desde: 0, volumen: m.volumen });
  }
  return { p, puestos: momentos.length };
}
