/**
 * Los sonidos que Geeper pone solo en un video: qué suena, cuándo y a qué volumen. Las reglas están en
 * diseno-sonido.ts; aquí se eligen los sonidos (una sola familia por video, según el tema), se mide la voz y se
 * dejan en su pista, atados a lo que se ve. Sólo procesador.
 */
import path from "node:path";
import { leerProyecto } from "./almacen";
import { animoSugerido, esFondo, LICENCIA_REAL, musicaLibreActual, nombradosEnVideo, sonidoLibre, traerSonido, type SonidoLibre } from "./audio-libre";
import { db } from "./db";
import { anclaDePalabra, cambiosQueSuenan, PISTA_AUTO, SonidosAuto, volumenJunto, type Ancla, type ClaseSonido } from "./diseno-sonido";
import { aplicarEdicion } from "./ediciones";
import { validarProyecto, type Proyecto } from "./esquema";
import { duracionEscenas, escenasEnLinea } from "./linea-escenas";
import { medirSonoridad } from "./qc";

/** Una familia de materiales por video: mezclarlas suena a plantilla. Los de cada lista se turnan. */
const FAMILIAS = {
  calido: { cambio: ["r-whoosh-cloth", "r-swipe-velvet", "r-slide-paper"], texto: ["r-pop-mouth", "r-pop-soft"] },
  nitido: { cambio: ["r-whoosh-soft", "r-swipe-velvet", "r-slide-paper"], texto: ["r-tick-key", "r-toggle-key-down", "r-click-mouse"] },
  alegre: { cambio: ["r-whoosh-sweep", "r-whoosh-fast", "r-whoosh-soft"], texto: ["r-pop-bubble", "r-cork-bottle", "r-bubblewrap-pop"] },
  cine: { cambio: ["r-whoosh-deep", "r-whoosh-heavy", "r-fall-air"], texto: ["r-thump-book", "r-thump-door"] },
} as const;
type Familia = keyof typeof FAMILIAS;
const FAMILIA_DE_ANIMO: Record<string, Familia> = {
  calm: "calido", lofi: "calido", romantic: "calido", corporate: "nitido", upbeat: "alegre", playful: "alegre", cinematic: "cine", dramatic: "cine",
};
export const familiaDe = (p: Proyecto) => FAMILIAS[FAMILIA_DE_ANIMO[animoSugerido(`${p.tema} ${p.nombre}`)] ?? "nitido"];

/**
 * La nota que más suena en cada canción de audio-libre/ (medida con un cromagrama): el cierre va en esa nota para no
 * desafinar. «good-morning-energy» no está porque la medida no fue clara; sin nota conocida, no hay cierre.
 */
const NOTA_DE_CANCION: Record<string, string> = {
  "bright-side": "a", candlelight: "c", "clear-vision": "b", "coffee-break": "g", "dark-pulse": "a", "epic-journey": "b", "final-stand": "a",
  "first-kiss": "fs", "forward-motion": "g", "gentle-tide": "g", "jelly-bounce": "g", "late-night-study": "g", "morning-mist": "f",
  "pogo-parade": "g", "rainy-window": "g", "rising-horizon": "as", "slow-dance": "ds", "still-water": "g", "sunrise-run": "a",
  "team-spirit": "g", "tension-rising": "a", "tiny-circus": "g", "vast-skies": "c",
};
/** El título de la tarjeta final empieza a entrar una décima después que ella. */
const TITULO_DEL_CIERRE = 0.1;
/** Un texto entra en 0,35 s frenando: a las siete centésimas ya va por la mitad, que es cuando se ve llegar. */
const TEXTO_SE_VE = 0.07;
/** Dos sonidos más cerca que esto se pisan. */
const SEPARACION = 0.5;
const MAX_NOMBRADO = 4;
const MAX_FONDO_NOMBRADO = 10;
/** Si la voz no se puede medir: lo normal de las voces de Geeper. */
const LUFS_VOZ = -16;

function notaDeCierre(p: Proyecto): SonidoLibre | null {
  const nota = NOTA_DE_CANCION[musicaLibreActual(p)?.id ?? ""];
  if (!nota) return null;
  return {
    id: `nota-${nota}`, tipo: "efecto", nombre: "Nota de piano del cierre", grupo: "logro", en: "Closing piano note", busca: "", oye: [], pico: 0.03, lufs: -20,
    licencia: LICENCIA_REAL, segundos: 4, sha256: "", archivo: `notas/${nota}.ogg`,
  };
}

export interface SonidoPuesto { sonido: SonidoLibre; clase: ClaseSonido; inicio: number; segundos?: number; ancla: Ancla | null; desfase: number }
export interface OpcionesSolos {
  cambios?: boolean;
  /** Las cosas que nombra la voz: `true` = todas las que encuentre; una lista = sólo esas. */
  nombrados?: boolean | readonly string[];
  /** Cuánto dura la tarjeta final (s); sin ella no hay nota de cierre. */
  tarjeta?: number;
}

/** Qué suena y cuándo, en orden y sin amontonarse: manda lo que nombra la voz, después los textos y al final los cambios. */
export function sonidosPara(p: Proyecto, { cambios = true, nombrados = true, tarjeta = 0 }: OpcionesSolos = {}): SonidoPuesto[] {
  const familia = familiaDe(p);
  const hay = p.pistas.some((x) => x.id === "visual" && x.clips.length); // Un clip de un video largo puede no tener escenas.
  const escenas = hay ? escenasEnLinea(p) : [];
  const turno = (ids: readonly string[], i: number) => sonidoLibre(ids[i % ids.length]!);
  /** `cae`: cuándo tiene que oírse lo fuerte del sonido, que no es cuando empieza el archivo. */
  const queCae = (sonido: SonidoLibre | null | undefined, clase: ClaseSonido, cae: number, ancla: Ancla, enAncla: number, segundos?: number) => {
    if (!sonido) return [];
    const inicio = Math.max(0, cae - (sonido.pico ?? 0));
    return [{ cae, s: { sonido, clase, inicio, segundos, ancla, desfase: inicio - enAncla } }];
  };

  const dichos = nombrados === false || !hay ? [] : nombradosEnVideo(p).filter((n) => nombrados === true || nombrados.includes(n.id));
  const deVoz = dichos.flatMap((n) => {
    const sonido = sonidoLibre(n.id)!;
    const escena = escenas.findLast((e) => e.inicio <= n.inicio + 0.05);
    const queda = escena ? escena.inicio + escena.duracion - n.inicio : MAX_NOMBRADO;
    const segundos = esFondo(sonido) ? Math.min(MAX_FONDO_NOMBRADO, Math.max(3, queda)) : Math.min(MAX_NOMBRADO, sonido.segundos);
    const clase: ClaseSonido = esFondo(sonido) ? "fondo" : "nombrado";
    return [{ cae: n.inicio, s: { sonido, clase, inicio: n.inicio, segundos: Math.round(segundos * 10) / 10, ancla: anclaDePalabra(p, n.inicio), desfase: 0 } }];
  });
  const deTexto = p.textos.toSorted((a, b) => a.inicio - b.inicio)
    .flatMap((x, i) => queCae(turno(familia.texto, i), "texto", x.inicio + TEXTO_SE_VE, { a: "texto", texto: x.id }, x.inicio));
  const deCambio = !cambios || !hay ? [] : cambiosQueSuenan(p)
    .flatMap((c, i) => queCae(turno(familia.cambio, i), "cambio", c.inicio, { a: "escena", escena: c.escena }, c.inicio));
  const fin = hay ? duracionEscenas(p) : 0;
  const deCierre = tarjeta > 1 ? queCae(notaDeCierre(p), "cierre", fin + TITULO_DEL_CIERRE, { a: "cierre" }, fin, tarjeta - TITULO_DEL_CIERRE) : [];

  const quedan: { cae: number; s: SonidoPuesto }[] = [];
  for (const x of [...deVoz, ...deCierre, ...deTexto, ...deCambio]) if (quedan.every((q) => Math.abs(q.cae - x.cae) >= SEPARACION)) quedan.push(x);
  return quedan.map((x) => x.s).sort((a, b) => a.inicio - b.inicio);
}

/** Lo que mide la voz del video (LUFS): la grabación que más se usa. */
async function sonoridadDeVoz(dir: string, p: Proyecto): Promise<number> {
  const usa = new Map<string, number>();
  for (const c of p.pistas.find((x) => x.id === "voz")?.clips ?? []) usa.set(c.asset, (usa.get(c.asset) ?? 0) + c.rango.duracion);
  const voz = p.assets[[...usa].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ""];
  if (!voz) return LUFS_VOZ;
  const lufs = Number((await medirSonoridad(path.join(dir, voz.ruta)).catch(() => null))?.input_i);
  return lufs > -45 && lufs < 0 ? lufs : LUFS_VOZ;
}

/** Sin los sonidos automáticos. Queda anotado que los tuvo, para no insistir en los próximos. No guarda. */
export function quitarSonidosSolos(original: Proyecto): Proyecto {
  if (!original.pistas.some((x) => x.id === PISTA_AUTO)) return original;
  return validarProyecto({ ...original, pistas: original.pistas.filter((x) => x.id !== PISTA_AUTO), origen: { ...original.origen, sonidos: { anclas: {} } } });
}

/** Pone (o vuelve a poner) los sonidos automáticos. Devuelve el proyecto y cuántos puso. No guarda. */
export async function ponerSonidosSolos(dir: string, original: Proyecto, op: OpcionesSolos = {}): Promise<{ p: Proyecto; puestos: number }> {
  let p = quitarSonidosSolos(original);
  const suenan = sonidosPara(p, op);
  if (!suenan.length) return { p, puestos: 0 };
  const voz = await sonoridadDeVoz(dir, p);
  const traidos = new Map<string, string>();
  const anclas: SonidosAuto["anclas"] = {};
  for (const s of suenan) {
    const clave = `${s.sonido.id} ${s.segundos ?? ""}`;
    if (!traidos.has(clave)) {
      const r = await traerSonido(dir, p, s.sonido, s.segundos);
      p = r.p;
      traidos.set(clave, r.asset);
    }
    p = aplicarEdicion(p, {
      tipo: "agregarClipLibre", pista: PISTA_AUTO, asset: traidos.get(clave)!, inicio: s.inicio, desde: 0, volumen: volumenJunto(s.clase, s.sonido.lufs, voz),
    });
    const clip = p.pistas.find((x) => x.id === PISTA_AUTO)!.clips.at(-1)!;
    if (s.ancla) anclas[clip.id] = { ancla: s.ancla, desfase: s.desfase };
  }
  return { p: validarProyecto({ ...p, origen: { ...p.origen, sonidos: { anclas } } }), puestos: suenan.length };
}

/** ¿La persona los quitó en al menos dos de estos videos (los últimos que los tuvieron)? */
export const sonidosDeSobra = (ultimos: Proyecto[]) =>
  ultimos.filter((p) => !p.pistas.some((x) => x.id === PISTA_AUTO && x.clips.length)).length >= 2;

/**
 * Los sonidos con que nace un video nuevo: textos, los pocos cambios que lo piden y el cierre. Lo que nombra la voz se ofrece
 * en el editor, no se pone sin preguntar. Sin nada si ya los quitó dos veces; si algo falla, el video sigue sin ellos.
 */
export async function conSonidosDeInicio(dir: string, p: Proyecto, tarjeta: number, log: (t: string) => void): Promise<Proyecto> {
  try {
    const filas = await db.proyecto.findMany({ where: { id: { not: p.id }, estado: { not: "papelera" } }, orderBy: { creado: "desc" }, take: 12, select: { slug: true } });
    const previos = (await Promise.all(filas.map((f) => leerProyecto(f.slug).catch(() => null)))).filter((x) => !!x);
    if (sonidosDeSobra(previos.filter((x) => SonidosAuto.safeParse(x.origen.sonidos).success).slice(0, 3))) return p;
    const r = await ponerSonidosSolos(dir, p, { nombrados: false, tarjeta });
    if (r.puestos) log(`Sonidos: ${r.puestos} puestos solos (se quitan en «Efectos de sonido»).`);
    return r.p;
  } catch (e) {
    log(`Aviso: los sonidos automáticos no se pusieron (${(e as Error).message}).`);
    return p;
  }
}
