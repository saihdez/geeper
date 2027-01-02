/**
 * Exporta un geeper.json a OpenTimelineIO (.otio, JSON) para terminarlo a mano en un editor profesional:
 * FilmCraft (storytold/filmcraft, `crates/interchange/src/otio.rs`), DaVinci Resolve o Premiere.
 *
 * Reproduce la línea de tiempo que arma la mezcla (`mezcla.ts`) y el compilador:
 * - V1 «Visual»: hueco de ENTRADA y un clip por escena, con el rango del clip visual.
 * - A1 «Voz»: hueco de ENTRADA y los tramos de voz en orden.
 * - A2 «Música»: desde 0 y recortada a la duración de las escenas (la tarjeta final no va: es gráfica).
 * Cada clip visual lleva un marcador con el texto de su escena; los subtítulos van aparte en el .srt.
 */
import path from "node:path";
import { aplicarEstilo, pistasLibres, type Asset, type Proyecto } from "./esquema";
import { metricas } from "./formatos";
import { ENTRADA, duracionEscenas, escenasEnLinea } from "./linea";

type J = Record<string, unknown>;

/**
 * Volumen lineal (el que usa `mezcla.ts`) → ganancia en dB para FilmCraft (`metadata.filmcraft.gain_db`,
 * `crates/interchange/src/otio.rs`). Sin esto, FilmCraft pone la música a 0 dB y tapa la voz.
 */
const aDb = (v: number): number => Math.round(Math.max(-96, 20 * Math.log10(Math.max(v, 1e-6))) * 100) / 100;

/**
 * Ajustes de secuencia que lee FilmCraft (`SequenceSettings` de `crates/project/src/sequence.rs`). Sin
 * ellos crea la secuencia en 1920×1080 y un short 9:16 abre en horizontal. Todos estos campos son
 * obligatorios en su deserializador: si falta uno, descarta el bloque entero en silencio.
 */
function ajustesFilmcraft(p: Proyecto): J {
  const { W, H } = metricas(p.formato);
  return {
    width: W, height: H, frame_rate: { num: p.fps, den: 1 }, par: [1, 1], sample_rate: 48_000, drop_frame: false,
    preset: `Custom ${W}x${H} ${p.fps}`, audio_master: "Stereo", preview_codec: "ProRes 422",
    max_bit_depth: false, max_render_quality: false, working_space: "Rec. 709",
  };
}

const rt = (s: number, rate: number): J => ({ OTIO_SCHEMA: "RationalTime.1", rate, value: Math.round(s * rate * 1000) / 1000 });
const tr = (inicio: number, duracion: number, rate: number): J => ({
  OTIO_SCHEMA: "TimeRange.1",
  start_time: rt(inicio, rate),
  duration: rt(duracion, rate),
});

const hueco = (duracion: number, rate: number): J => ({
  OTIO_SCHEMA: "Gap.1", name: "", source_range: tr(0, duracion, rate), effects: [], markers: [], enabled: true, metadata: {},
});

function referencia(a: Asset, dirProyecto: string, rate: number, sustituto?: string): J {
  // `sustituto`: el mismo medio en un formato que el editor lee (un SVG pasado a PNG, ver otio-svg.ts).
  const abs = sustituto ?? path.resolve(dirProyecto, a.ruta);
  return {
    OTIO_SCHEMA: "ExternalReference.1",
    name: path.basename(abs),
    target_url: `file://${abs.split("/").map(encodeURIComponent).join("/")}`,
    available_range: a.duracion ? tr(0, a.duracion, rate) : null,
    available_image_bounds: null,
    metadata: { geeper: { asset: a.id, source: a.source, licencia: a.licencia } },
  };
}

function clip(nombre: string, a: Asset, dir: string, inicio: number, duracion: number, rate: number, extra: { markers?: J[]; metadata?: J; sustituto?: string } = {}): J {
  return {
    OTIO_SCHEMA: "Clip.2",
    name: nombre,
    source_range: tr(inicio, duracion, rate),
    effects: [],
    markers: extra.markers ?? [],
    enabled: true,
    media_references: { DEFAULT_MEDIA: referencia(a, dir, rate, extra.sustituto) },
    active_media_reference_key: "DEFAULT_MEDIA",
    metadata: extra.metadata ?? {},
  };
}

const pistaOtio = (nombre: string, kind: "Video" | "Audio", children: J[]): J => ({
  OTIO_SCHEMA: "Track.1", name: nombre, kind, source_range: null, children, effects: [], markers: [], enabled: true, metadata: {},
});

type Linea = ReturnType<typeof escenasEnLinea>[number];
/** Lo que comparten los pasos de la exportación. */
interface Ctx {
  p: Proyecto;
  rate: number;
  dir: string;
  sustitutos: Record<string, string>;
  activo(id: string): Asset;
}

/** Fundido de entrada: transición OTIO entre la escena anterior y ésta. */
function transicionDeEntrada(e: Linea, rate: number): J | null {
  const t = e.visual.transicion;
  if (e.indice === 0 || t?.tipo !== "fundido") return null;
  const d = Math.min(t.duracion, e.duracion);
  return {
    // «Cross Dissolve»: el nombre que FilmCraft reconoce sin aviso (Resolve y Premiere usan el tipo).
    OTIO_SCHEMA: "Transition.1", name: "Cross Dissolve", transition_type: "SMPTE_Dissolve",
    in_offset: rt(0, rate), out_offset: rt(d, rate), metadata: { geeper: { transicion: t } },
  };
}

/**
 * Los clips de una escena. Igual que el compilador: la primera escena cubre la ENTRADA y, si el clip se
 * acaba antes que la escena, vuelve a empezar desde 0 (un tramo por vuelta). Con velocidad, el clip consume
 * `velocidad` segundos de material por segundo de línea.
 */
function clipsDeEscena(c: Ctx, e: Linea): J[] {
  const n = `Escena ${e.indice + 1}`;
  const nota = e.escena.texto.length > 120 ? `${e.escena.texto.slice(0, 117)}…` : e.escena.texto;
  const a = c.activo(e.visual.asset);
  const v = e.visual;
  const velocidad = v.velocidad ?? 1;
  const meta = {
    geeper: {
      escena: e.escena.id, ajuste: v.ajuste ?? null, ancla: v.ancla ?? null,
      movimiento: v.movimiento ?? null, color: v.color ?? null, transicion: v.transicion ?? null, efectos: v.efectos ?? null,
    },
  };
  const largo = e.duracion + (e.indice === 0 ? ENTRADA : 0);
  const clips: J[] = [];
  let t = 0;
  let desde = v.rango.inicio;
  for (let k = 0; t < largo - 1e-3 && k < 50; k++) {
    const disponible = a.tipo === "imagen" || !a.duracion ? largo - t : (a.duracion - desde) / velocidad;
    if (disponible < 0.05) {
      desde = 0;
      continue;
    }
    const dur = Math.min(largo - t, disponible);
    const clipEscena = clip(k === 0 ? n : `${n} (vuelta ${k + 1})`, a, c.dir, desde, a.tipo === "imagen" ? dur : dur * velocidad, c.rate, {
      sustituto: c.sustitutos[a.id],
      markers: k === 0 ? [{
        OTIO_SCHEMA: "Marker.2", name: nota, color: "CYAN", comment: e.escena.texto,
        marked_range: tr(desde, 0, c.rate), metadata: { geeper: { escena: e.escena.id } },
      }] : [],
      metadata: meta,
    });
    if (velocidad !== 1 && a.tipo !== "imagen") clipEscena.effects = [{ OTIO_SCHEMA: "LinearTimeWarp.1", name: "Velocidad", effect_name: "LinearTimeWarp", time_scalar: velocidad, metadata: {} }];
    clips.push(clipEscena);
    t += dur;
    desde = 0;
  }
  return clips;
}

/** Voz: un clip por tramo (lo que queda tras los recortes de la edición por texto). */
function clipsDeVoz(c: Ctx, e: Linea): J[] {
  return e.tramos.map((x, j) =>
    clip(e.tramos.length > 1 ? `Voz ${e.indice + 1}.${j + 1}` : `Voz ${e.indice + 1}`, c.activo(e.voz.asset), c.dir, x.inicio, x.fin - x.inicio, c.rate, {
      metadata: { geeper: { escena: e.escena.id, tramo: j } },
    }));
}

function pistaMusica(c: Ctx, total: number): J | null {
  const m = c.p.pistas.find((x) => x.id === "musica")?.clips[0];
  if (!m) return null;
  const a = c.activo(m.asset);
  const dur = Math.min(total, a.duracion ? a.duracion - m.rango.inicio : total);
  return pistaOtio("Música", "Audio", [
    clip("Música", a, c.dir, m.rango.inicio, dur, c.rate, {
      metadata: { geeper: { volumen: m.volumen ?? 0.15, ducking: true, ...(m.sonido ? { sonido: m.sonido } : {}) }, filmcraft: { gain_db: aDb(m.volumen ?? 0.15) } },
    }),
  ]);
}

/** Pista libre (superposición de video o efectos de sonido), con huecos hasta cada clip. */
function pistaLibre(c: Ctx, pi: ReturnType<typeof pistasLibres>[number]): J {
  const hijos: J[] = [];
  let cursor = 0;
  for (const x of [...pi.clips].sort((a, b) => (a.inicio ?? 0) - (b.inicio ?? 0))) {
    const ini = x.inicio ?? 0;
    if (ini > cursor + 1e-3) hijos.push(hueco(ini - cursor, c.rate));
    const a = c.activo(x.asset);
    const enLinea = x.rango.duracion / (x.velocidad ?? 1);
    hijos.push(clip(x.id, a, c.dir, x.rango.inicio, x.rango.duracion, c.rate, {
      sustituto: c.sustitutos[a.id],
      metadata: {
        geeper: {
          volumen: x.volumen ?? null, opacidad: x.opacidad ?? null, transicion: x.transicion ?? null, movimiento: x.movimiento ?? null,
          efectos: x.efectos ?? null, fusion: x.fusion ?? null,
        },
        ...(pi.tipo === "audio" && x.volumen !== undefined ? { filmcraft: { gain_db: aDb(x.volumen) } } : {}),
      },
    }));
    cursor = Math.max(cursor, ini + enLinea);
  }
  return pistaOtio(pi.tipo === "video" ? `Superposición ${pi.id}` : `Efectos ${pi.id}`, pi.tipo === "video" ? "Video" : "Audio", hijos);
}

const colorDeMarcador = (tipo: string) => (tipo === "corte" ? "RED" : tipo === "pulso" ? "GREEN" : "YELLOW");

function marcadoresDeLinea(p: Proyecto, rate: number): J[] {
  return [
    ...p.marcadores.map((mk) => ({
      OTIO_SCHEMA: "Marker.2", name: mk.nombre, color: colorDeMarcador(mk.tipo), comment: "",
      marked_range: tr(mk.tiempo, 0, rate), metadata: { geeper: { tipo: mk.tipo } },
    })),
    // Textos superpuestos: como marcadores con su duración (el editor los vuelve a poner a mano).
    ...p.textos.map((tx) => ({
      OTIO_SCHEMA: "Marker.2", name: tx.texto, color: "MAGENTA", comment: `${tx.estilo}, ${tx.posicion}`,
      marked_range: tr(tx.inicio, tx.duracion, rate), metadata: { geeper: { texto: tx } },
    })),
  ];
}

/** `sustitutos`: id de asset → archivo que lo reemplaza en el .otio (los SVG, que FilmCraft no lee, como PNG). */
export function aOtio(original: Proyecto, dirProyecto: string, sustitutos: Record<string, string> = {}): J {
  const p = aplicarEstilo(original);
  const rate = p.fps;
  const c: Ctx = {
    p, rate, dir: dirProyecto, sustitutos,
    activo: (id) => {
      const a = p.assets[id];
      if (!a) throw new Error(`Falta el asset ${id}`);
      return a;
    },
  };
  const total = duracionEscenas(p);

  const visual: J[] = [];
  const voz: J[] = [hueco(ENTRADA, rate)];
  for (const e of escenasEnLinea(p)) {
    const transicion = transicionDeEntrada(e, rate);
    if (transicion) visual.push(transicion);
    visual.push(...clipsDeEscena(c, e));
    voz.push(...clipsDeVoz(c, e));
  }

  const musica = pistaMusica(c, total);
  const pistas: J[] = [pistaOtio("Visual", "Video", visual), pistaOtio("Voz", "Audio", voz), ...(musica ? [musica] : []), ...pistasLibres(p).map((pi) => pistaLibre(c, pi))];

  return {
    OTIO_SCHEMA: "Timeline.1",
    name: p.nombre,
    global_start_time: null,
    tracks: {
      OTIO_SCHEMA: "Stack.1", name: "tracks", source_range: null, children: pistas, effects: [], enabled: true,
      markers: marcadoresDeLinea(p, rate),
      metadata: {},
    },
    metadata: {
      geeper: {
        proyecto: p.id, formato: p.formato, plantilla: p.plantilla, fps: p.fps, duracion: total,
        comercial: p.comercial, plataformas: p.plataformas,
      },
      filmcraft: { settings: ajustesFilmcraft(p) },
    },
  };
}

/**
 * Las rutas del .otio son de Linux (`file:///home/...`) y un editor en Windows no las encuentra: las pasa a
 * la carpeta de red de WSL (`file://wsl.localhost/<distro>/home/...`, que FilmCraft lee como
 * `\\wsl.localhost\<distro>\home\...`). Devuelve una copia; no cambia el original.
 */
export function rutasParaWindows(otio: J, distro: string): J {
  const host = `file://wsl.localhost/${encodeURIComponent(distro)}`;
  const recorrer = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(recorrer);
    if (!v || typeof v !== "object") return v;
    return Object.fromEntries(Object.entries(v).map(([k, x]) =>
      [k, k === "target_url" && typeof x === "string" && x.startsWith("file:///") ? host + x.slice("file://".length) : recorrer(x)]));
  };
  return recorrer(otio) as J;
}

/** Lo que sólo vive en el render de Hyperframes y no viaja en el .otio. */
export const NO_VIAJA = [
  "subtítulos animados (van en el .srt)",
  "chip de marca, zoom en los cortes y tarjeta final",
  "fondo desenfocado del modo «contener»",
  "ducking de la música (el volumen sí viaja: gain_db para FilmCraft; el ducking se anota en metadata.geeper)",
  "el sonido elegido para la música (se anota en metadata.geeper)",
  "textos superpuestos (van como marcadores con su duración)",
  "movimiento de cámara, color, efectos, modo de fusión, opacidad y transiciones que no son fundido (en metadata.geeper)",
] as const;
