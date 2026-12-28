/**
 * Lee las cuentas que sigue cada marca y las preguntas de la gente para «Qué funciona» (lib/referentes.ts). Sólo red y
 * procesador: no pasa por la cola, no usa la tarjeta ni una IA y no baja ningún video. El worker lo repite cada semana.
 */
import { interpretarEntrada, type RedPerfil } from "@/lib/anuncios/espia";
import { videosPublicados } from "@/lib/estadisticas/vista";
import { ytdlp } from "@/lib/fuentes";
import { leerNegocios } from "@/lib/perfil-disco";
import {
  conCambios, losQueDestacan, MAX_CUENTAS, medir, preguntasDe, sinReferentes, VER_CAMBIOS_MS, type Comentario, type CuentaReferente, type PreguntaGente, type Referentes,
} from "@/lib/referentes";
import { cambiarReferentes, leerReferentes } from "@/lib/referentes-disco";
import { obtenerRed } from "./redes/index";
import { listarPerfil, sinDetalle } from "./anuncios/espia-trabajo";

export const CADA_MS = 7 * 86_400_000;
/** Una lectura que lleva más que esto se cortó (se cerró Geeper a la mitad): se puede volver a pedir. */
const LECTURA_MAX_MS = 15 * 60_000;
/** Videos de los que se leen comentarios en cada lectura, y cuántos de cada uno. */
const VIDEOS_COMENTARIOS = 6;
const COMENTARIOS = 60;

export const estaLeyendo = (r: Referentes, ahora = Date.now()) => !!r.leyendo && ahora - Date.parse(r.leyendo) < LECTURA_MAX_MS;

function cuentaDe(enlace: string, red: RedPerfil): Pick<CuentaReferente, "red" | "url" | "nombre"> {
  const e = interpretarEntrada(enlace, red);
  if (!e) throw new Error("Pega el enlace de la cuenta o escribe @usuario.");
  if (e.tipo !== "cuenta" || e.red === "facebook" || e.red === "otra") throw new Error("Ese enlace es de un video: pega el del perfil de la cuenta.");
  return { red: e.red, url: e.url, nombre: e.nombre };
}

export async function sumarCuenta(negocioId: string, enlace: string, red: RedPerfil): Promise<Referentes> {
  if (!leerNegocios().negocios.some((n) => n.id === negocioId)) throw new Error("Ese negocio ya no existe. Recarga la página.");
  const nueva = cuentaDe(enlace, red);
  return cambiarReferentes(negocioId, (r) => {
    if (r.cuentas.some((c) => c.red === nueva.red && c.url.toLowerCase() === nueva.url.toLowerCase())) return r;
    if (r.cuentas.length >= MAX_CUENTAS) throw new Error(`Caben ${MAX_CUENTAS} cuentas. Quita una para sumar otra.`);
    return { ...r, cuentas: [...r.cuentas, { ...nueva, leida: null, error: "", piezas: [] }] };
  });
}

export const quitarCuenta = (negocioId: string, url: string): Promise<Referentes> =>
  cambiarReferentes(negocioId, (r) => ({ ...r, cuentas: r.cuentas.filter((c) => c.url !== url) }));

async function leerCuenta(c: CuentaReferente, ahora: string): Promise<CuentaReferente> {
  try {
    const pubs = await listarPerfil({ tipo: "cuenta", red: c.red, url: c.url, nombre: c.nombre });
    const piezas = pubs.filter((p) => p.video).slice(0, 60).map((p) => ({ url: p.url.slice(0, 600), texto: p.texto.slice(0, 400), valor: p.valor, fecha: p.fecha, duracion: p.duracion ?? null }));
    if (!piezas.length) return { ...c, error: "No tiene videos públicos." };
    return { ...c, piezas, leida: ahora, error: "" };
  } catch (e) {
    // Se queda con lo de la última vez: un perfil que no abre hoy no borra lo aprendido.
    console.warn(`[referentes] ${c.red} ${c.nombre}: ${e instanceof Error ? e.message : String(e)}`);
    return { ...c, error: sinDetalle(e).slice(0, 300) };
  }
}

async function comentariosDe(url: string): Promise<Comentario[]> {
  // Sólo tres campos: la ficha entera (-J) pesa más que lo que guarda `ytdlp` de la salida y llega cortada.
  const r = await ytdlp(["--skip-download", "--write-comments", "--extractor-args", `youtube:max_comments=${COMENTARIOS},${COMENTARIOS},0,0;comment_sort=top`, "-O", "%(comments.:.{text,like_count,author_is_uploader})j", url], undefined, AbortSignal.timeout(90_000));
  const salida = r.stdout.trim();
  const comentarios = (salida && salida !== "NA" ? JSON.parse(salida) : []) as { text?: string; like_count?: number | null; author_is_uploader?: boolean }[];
  return comentarios.map((c) => ({ texto: c.text ?? "", meGusta: c.like_count ?? 0, url, delAutor: c.author_is_uploader === true }));
}

/** Preguntas de los videos de YouTube que más destacan (las otras redes no dejan leer comentarios sin cuenta). */
async function leerPreguntas(r: Referentes, ahora: number): Promise<PreguntaGente[] | null> {
  const videos = losQueDestacan(medir(r, ahora).filter((m) => m.red === "youtube"), VIDEOS_COMENTARIOS);
  if (!videos.length) return [];
  const todos: Comentario[] = [];
  let leidos = 0;
  for (const v of videos) {
    await comentariosDe(v.url).then((c) => { todos.push(...c); leidos++; }, (e: unknown) => console.warn(`[referentes] comentarios de ${v.url}: ${sinDetalle(e)}`));
  }
  return leidos ? preguntasDe(todos) : null;
}

async function propiasDe(negocioId: string): Promise<Referentes["propias"]> {
  return (await videosPublicados()).filter((v) => v.negocioId === negocioId).map((v) => ({
    url: v.url ?? "", texto: (v.concepto?.gancho || v.titulo).slice(0, 400), valor: v.estadisticas?.vistas ?? null,
    fecha: v.publicada ? Date.parse(v.publicada) / 1000 : null, duracion: null, cuenta: `${obtenerRed(v.red).nombre} · ${v.cuenta}`.slice(0, 120),
  }));
}

/** Lee todo lo de una marca. `soloNuevas`: sólo las cuentas que nunca se leyeron (al sumar una). */
async function leer(negocioId: string, soloNuevas: boolean): Promise<void> {
  try {
    const cuando = new Date().toISOString();
    const hechas = new Set<string>();
    // Se vuelve a mirar la lista en cada vuelta: la persona puede sumar otra cuenta mientras se lee.
    for (;;) {
      const c = leerReferentes(negocioId).cuentas.find((x) => !hechas.has(x.url) && !(soloNuevas && x.leida));
      if (!c) break;
      hechas.add(c.url);
      const leida = await leerCuenta(c, cuando);
      // Se escribe de a una sobre lo último guardado: si mientras tanto la quitaron, no vuelve.
      await cambiarReferentes(negocioId, (r) => ({ ...r, cuentas: r.cuentas.map((x) => (x.url === c.url && x.red === c.red ? leida : x)) }));
    }
    const propias = await propiasDe(negocioId).catch((e: unknown) => { console.warn("[referentes] videos propios:", e); return null; });
    const conPropias = await cambiarReferentes(negocioId, (r) => ({ ...r, propias: propias ?? r.propias }));
    const preguntas = await leerPreguntas(conPropias, Date.now());
    await cambiarReferentes(negocioId, (r) => conCambios({ ...r, preguntas: preguntas ?? r.preguntas, medido: soloNuevas && r.medido ? r.medido : cuando }, Date.now()));
  } finally {
    await cambiarReferentes(negocioId, (r) => ({ ...r, leyendo: null }));
  }
}

/** Lee unas cuentas y las mide sin guardar nada: para la terminal y los otros proyectos. */
export async function mirarCuentas(entradas: { enlace: string; red: RedPerfil }[]): Promise<Referentes> {
  const cuando = new Date().toISOString();
  const cuentas = await Promise.all(entradas.map((x) => leerCuenta({ ...cuentaDe(x.enlace, x.red), leida: null, error: "", piezas: [] }, cuando)));
  const r = { ...sinReferentes(), cuentas, medido: cuando };
  return { ...r, preguntas: (await leerPreguntas(r, Date.now())) ?? [] };
}

/** Empieza a leer y devuelve la lectura en curso; null si ya había una. */
export async function empezarLectura(negocioId: string, op: { soloNuevas?: boolean } = {}): Promise<{ fin: Promise<void> } | null> {
  let tomada = false;
  await cambiarReferentes(negocioId, (r) => {
    if (estaLeyendo(r) || !r.cuentas.length) return r;
    tomada = true;
    return { ...r, leyendo: new Date().toISOString() };
  });
  return tomada ? { fin: leer(negocioId, op.soloNuevas === true) } : null;
}

/** Para el worker: lee la primera marca que toque (una por llamada). Devuelve cuál y si algo cambió, o null. */
export async function leerSiToca(ahora = Date.now()): Promise<{ nombre: string; cambio: boolean } | null> {
  for (const n of leerNegocios().negocios) {
    const r = leerReferentes(n.id);
    if (!r.cuentas.length || estaLeyendo(r, ahora) || (r.medido && ahora - Date.parse(r.medido) < CADA_MS)) continue;
    const l = await empezarLectura(n.id);
    if (!l) continue;
    await l.fin;
    const c = leerReferentes(n.id).cambios;
    return { nombre: n.nombre, cambio: !!c && Date.parse(c.cuando) >= ahora };
  }
  return null;
}

/** Para la campana: las marcas en las que cambió qué funciona, durante una semana. */
export function cambiosRecientes(ahora = Date.now()): { id: string; nombre: string; cuando: string }[] {
  return leerNegocios().negocios.flatMap((n) => {
    try {
      const c = leerReferentes(n.id).cambios;
      return c && ahora - Date.parse(c.cuando) < VER_CAMBIOS_MS ? [{ id: n.id, nombre: n.nombre, cuando: c.cuando }] : [];
    } catch {
      return []; // la página de esa marca ya explica el problema
    }
  });
}

export interface CuentaSugerida { nombre: string; enlace: string; vistas: number; ejemplo: string }

/** Canales de YouTube que hablan de un tema, de los más vistos a los menos (sin contar los que casi nadie ve). */
export async function buscarCuentas(consulta: string): Promise<CuentaSugerida[]> {
  const r = await ytdlp(["--extractor-args", "youtube:lang=es", "--flat-playlist", "--playlist-end", "50", "-J", `https://www.youtube.com/results?search_query=${encodeURIComponent(consulta)}`], undefined, AbortSignal.timeout(60_000));
  const j = JSON.parse(r.stdout) as { entries?: { channel?: string | null; uploader_id?: string | null; view_count?: number | null; title?: string }[] };
  const por = new Map<string, CuentaSugerida>();
  for (const e of j.entries ?? []) {
    if (!e.uploader_id?.startsWith("@") || !e.view_count) continue;
    const ya = por.get(e.uploader_id);
    if (ya) ya.vistas += e.view_count;
    else por.set(e.uploader_id, { nombre: e.channel ?? e.uploader_id, enlace: `https://www.youtube.com/${e.uploader_id}`, vistas: e.view_count, ejemplo: (e.title ?? "").slice(0, 120) });
  }
  return [...por.values()].filter((c) => c.vistas >= 1000).sort((a, b) => b.vistas - a.vistas).slice(0, 6);
}
