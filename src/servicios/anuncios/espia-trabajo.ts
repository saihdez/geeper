/**
 * El trabajo de «Mira qué le funciona a otros» (ver espia.ts). Dos pasos en la cola:
 *  1. `anuncios.espiar` (CPU): lista cada perfil, elige los videos que se dispararon, baja cada uno, saca
 *     el cuadro del segundo 1 y transcribe los primeros 15 s con whisper. El video se borra enseguida.
 *  2. `anuncios.plantillas` (fila de la tarjeta): el modelo local lee el texto en pantalla y arma las
 *     plantillas. Si la tarjeta está ocupada, espera su turno en gpu-lock.
 *
 * Todo queda en ~/geeper-data/anuncios/<campaña>/espia/espia.json, fuera de Campana.datos: la página
 * guarda la campaña entera cada vez que la persona escribe y pisaría lo que escribe el worker.
 */
import { randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { escribirAtomico, existe } from "@/lib/archivos";
import { PYTHON_CLIPS, ytdlp } from "@/lib/fuentes";
import { pedirJson, ErrorLlm } from "../llm-local";
import { correr, type Registro } from "@/lib/proceso";
import { db } from "@/lib/db";
import { dirDatos, FFMPEG, RAIZ_REPO } from "@/lib/rutas";
import { MODELO_WHISPER, transcribir } from "@/lib/voz";
import { transcribirWhisper, whisperDirectoDisponible } from "@/lib/whisper";
import {
  aplicarPlantillas, armarHuecos, buscarDisparados, construirPromptHuecos, conTexto, fechasDeCanal, leerShorts, titulosEnEspanol, conTitulosOriginales, MINIMO_PARA_HUECOS, RespuestaHuecos, repartir, construirPromptPlantillas, Espia, interpretarEntradas, METRICA, primerasFrases,
  RespuestaPlantillas, type CuentaEspiada, type Entrada, type PedidoEspia, type Publicacion, type VideoEspiado,
} from "@/lib/anuncios/espia";
import { modeloLocal } from "./ideas";
import { DatosCampana } from "@/lib/anuncios/esquema";
import { dirCampana } from "@/lib/anuncios/rutas-campana";

const SEGUNDOS_GANCHO = 15;
/** Sólo las palabras simples: el «Detalle técnico» (comando y rutas) va al registro, no a la pantalla. */
export const sinDetalle = (e: unknown) => (e instanceof Error ? e.message : String(e)).split(/\n\s*\n/)[0]!.trim();
/**
 * TikTok corta a yt-dlp a ratos («Unable to extract secondary user ID») si no se presenta como un
 * navegador; con curl_cffi y `--impersonate chrome` respondió siempre (probado el 2026-12-01).
 */
const comoNavegador = (red: string) => (red === "tiktok" ? ["--impersonate", "chrome"] : []);
const MAX_PUBLICACIONES = 50;

export function dirEspia(campanaId: string): string {
  return path.join(dirCampana(campanaId), "espia");
}
const rutaEspia = (campanaId: string) => path.join(dirEspia(campanaId), "espia.json");

export async function leerEspia(campanaId: string): Promise<Espia | null> {
  const r = rutaEspia(campanaId);
  if (!(await existe(r))) return null;
  const p = Espia.safeParse(JSON.parse(await fs.readFile(r, "utf8")));
  return p.success ? p.data : null;
}

export async function guardarEspia(campanaId: string, e: Espia): Promise<void> {
  await fs.mkdir(dirEspia(campanaId), { recursive: true });
  await escribirAtomico(rutaEspia(campanaId), JSON.stringify(Espia.parse(e), null, 1));
}

/** Lo que se guarda al encolar: valida las entradas ya, así los errores se ven antes de esperar. */
export function espiaNueva(pedido: PedidoEspia, trabajo: string | null, busqueda: string = randomUUID()): Espia {
  interpretarEntradas(pedido.entradas, pedido.red);
  return Espia.parse({ estado: "buscando", etapa: "En la fila", pedido, trabajo, busqueda, medido: new Date().toISOString() });
}

/** Lee la búsqueda y comprueba que siga siendo la de este trabajo (si no, no toca nada). */
async function leerPropia(campanaId: string, busqueda: string): Promise<Espia> {
  const e = await leerEspia(campanaId);
  if (!e) throw new Error("No encuentro la búsqueda: vuelve a pedirla desde la campaña.");
  if (e.busqueda !== busqueda) throw new Error(REEMPLAZADA);
  return e;
}
export const REEMPLAZADA = "Esta búsqueda fue reemplazada por otra más nueva: no hace falta relanzarla.";

interface Herr {
  log: Registro;
  etapa: (e: string, progreso: number) => Promise<void>;
  signal?: AbortSignal;
}

// ── Listar un perfil ────────────────────────────────────────────────────────────────────────────────

interface EntradaYt { url?: string; webpage_url?: string; view_count?: number | null; like_count?: number | null; timestamp?: number | null; duration?: number | null; title?: string; description?: string }

async function listarYtdlp(e: Pick<Entrada, "red" | "url">, signal?: AbortSignal, extra: string[] = []): Promise<Publicacion[]> {
  const r = await ytdlp([...comoNavegador(e.red), ...extra, "--flat-playlist", "--playlist-end", String(MAX_PUBLICACIONES), "-J", e.url], undefined, signal);
  const j = JSON.parse(r.stdout) as { entries?: EntradaYt[] };
  return (j.entries ?? []).flatMap((x) => {
    const url = x.webpage_url ?? x.url;
    if (!url) return [];
    return [{ url, fecha: x.timestamp ?? null, video: true, valor: x.view_count ?? null, texto: (x.description || x.title || "").slice(0, 600), duracion: x.duration ?? null }];
  });
}

/** Una página de YouTube sin el aviso de cookies. En inglés las vistas vienen siempre igual. */
async function paginaYoutube(url: string, signal?: AbortSignal, idioma = "en"): Promise<string> {
  const tope = AbortSignal.timeout(30_000);
  const r = await fetch(url, {
    headers: { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36", "accept-language": idioma, cookie: "SOCS=CAI" },
    signal: signal ? AbortSignal.any([signal, tope]) : tope,
  });
  if (r.status === 404) throw new Error("ese canal no existe (revisa cómo se escribe)");
  if (!r.ok) throw new Error("YouTube no respondió: prueba en unos minutos");
  return r.text();
}

/** Con menos Shorts que esto, el canal es de videos largos: se miran ésos. */
const POCOS_SHORTS = 5;

async function listarYoutube(e: Entrada, signal?: AbortSignal): Promise<Publicacion[]> {
  const html = await paginaYoutube(e.url, signal);
  const shorts = leerShorts(html).slice(0, MAX_PUBLICACIONES);
  const canal = /"externalId":"(UC[\w-]{22})"/.exec(html)?.[1];
  const noticias = canal ? await paginaYoutube(`https://www.youtube.com/feeds/videos.xml?channel_id=${canal}`, signal).catch(() => "") : "";
  if (shorts.length < POCOS_SHORTS) {
    const videos = { red: e.red, url: e.url.replace(/\/shorts$/, "/videos") };
    const [largos, enEspanol] = await Promise.all([
      listarYtdlp(videos, signal).catch((err: unknown) => {
        if (signal?.aborted || !shorts.length) throw err;
        return [];
      }),
      listarYtdlp(videos, signal, ["--extractor-args", "youtube:lang=es"]).catch(() => []),
    ]);
    if (largos.length > shorts.length) return conTitulosOriginales(largos, new Map(enEspanol.map((v) => [v.url.slice(-11), v.texto])), noticias);
  }
  const enEspanol = await paginaYoutube(e.url, signal, "es").then(titulosEnEspanol, () => new Map<string, string>());
  const fechas = fechasDeCanal(noticias);
  return conTitulosOriginales(shorts, enEspanol, noticias).map((s) => ({ ...s, fecha: fechas.get(s.url.slice(-11)) ?? null }));
}

const FALLOS_IG: Record<string, string> = {
  privado: "es privado, y sólo se pueden revisar perfiles públicos",
  "no-existe": "no existe (revisa cómo se escribe)",
  limite: "Instagram pidió esperar. Prueba en unos minutos, con menos perfiles a la vez",
};

async function listarInstagram(e: Entrada, signal?: AbortSignal): Promise<Publicacion[]> {
  const r = await correr(PYTHON_CLIPS, ["-I", path.join(RAIZ_REPO, "py", "espia_instagram.py")], {
    entrada: JSON.stringify({ usuario: e.url, max: MAX_PUBLICACIONES }),
    timeout: 180_000,
    signal,
  });
  const j = JSON.parse(r.stdout.trim().split("\n").pop() ?? "{}") as
    | { ok: true; publicaciones: { url: string; fecha: number; video: boolean; vistas: number | null; megusta: number; comentarios: number; texto: string }[] }
    | { ok: false; error: string; detalle: string };
  if (!j.ok) throw new Error(FALLOS_IG[j.error] ?? `no se pudo abrir (${j.detalle.slice(0, 120)})`);
  return j.publicaciones.map((p) => ({ url: p.url, fecha: p.fecha, video: p.video, valor: p.megusta, texto: p.texto }));
}

/** Los últimos videos de un perfil público, sin bajar ninguno. Lanza con el motivo en palabras simples. */
export function listarPerfil(e: Entrada, signal?: AbortSignal): Promise<Publicacion[]> {
  return e.red === "instagram" ? listarInstagram(e, signal) : e.red === "youtube" ? listarYoutube(e, signal) : listarYtdlp(e, signal);
}

// ── Un video: bajar, cuadro, voz ────────────────────────────────────────────────────────────────────

async function infoSuelto(url: string, red: string, signal?: AbortSignal): Promise<{ url: string; cuenta: string; valor: number | null; fecha: number | null; texto: string; metricaGusta: boolean }> {
  const r = await ytdlp([...comoNavegador(red), "-J", "--skip-download", "--playlist-items", "1", url], undefined, signal);
  let j = JSON.parse(r.stdout) as EntradaYt & { entries?: EntradaYt[]; uploader?: string; channel?: string; uploader_id?: string };
  if (j.entries?.[0]) j = { ...j, ...j.entries[0] };
  const vistas = j.view_count ?? null;
  // TikTok da en uploader_id un número: vale el primero que parezca @usuario.
  const usuario = [j.uploader_id, j.uploader].find((x) => x && /^@?[\w.]{1,40}$/.test(x) && !/^\d+$/.test(x));
  return {
    url: j.webpage_url ?? url,
    cuenta: usuario ? `@${usuario.replace(/^@/, "")}` : (j.channel ?? j.uploader ?? ""),
    valor: vistas ?? j.like_count ?? null,
    metricaGusta: vistas === null && j.like_count != null,
    fecha: j.timestamp ?? null,
    texto: (j.description || j.title || "").slice(0, 600),
  };
}

async function oirComienzo(video: string, tmp: string, log: Registro, signal?: AbortSignal): Promise<string> {
  const wav = path.join(tmp, "comienzo.wav");
  await correr(FFMPEG, ["-hide_banner", "-nostdin", "-loglevel", "error", "-y", "-i", video, "-t", String(SEGUNDOS_GANCHO), "-vn", "-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", wav], { signal });
  const palabras = (await whisperDirectoDisponible(MODELO_WHISPER))
    ? await transcribirWhisper(wav, { modelo: MODELO_WHISPER, idioma: "auto", log, signal })
    : await transcribir(wav, "es", log, { signal });
  return primerasFrases(palabras.map((p) => p.text).join(" "));
}

async function sacarCuadro(video: string, destino: string, signal?: AbortSignal): Promise<boolean> {
  for (const ss of ["1", "0"]) {
    await correr(FFMPEG, ["-hide_banner", "-nostdin", "-loglevel", "error", "-y", "-ss", ss, "-i", video, "-frames:v", "1", "-vf", "scale=540:-2", "-q:v", "4", destino], { signal, permitirFallo: true });
    if (await existe(destino)) return true;
  }
  return false;
}

async function procesarVideo(campanaId: string, v: VideoEspiado, h: Herr): Promise<VideoEspiado> {
  const tmp = await fs.mkdtemp(path.join(dirEspia(campanaId), ".tmp-"));
  try {
    await ytdlp([...comoNavegador(v.red), "-f", "b[height<=720]/bv*[height<=720]+ba/b", "--merge-output-format", "mp4", "--playlist-items", "1", "--max-filesize", "300M", "-o", path.join(tmp, "video.%(ext)s"), v.url], h.log, h.signal);
    const bajado = (await fs.readdir(tmp)).find((f) => f.startsWith("video.") && !f.endsWith(".part"));
    if (!bajado) throw new Error("No se pudo bajar el video.");
    const video = path.join(tmp, bajado);
    const imagen = path.join(dirEspia(campanaId), `${v.id}.jpg`);
    const conImagen = await sacarCuadro(video, imagen, h.signal);
    const dicho = await oirComienzo(video, tmp, h.log, h.signal).catch((e: unknown) => {
      h.log(`Sin voz en ${v.url}: ${(e as Error).message}`);
      return "";
    });
    return { ...v, dicho, imagen: conImagen ? path.relative(dirDatos(), imagen) : null, error: "" };
  } catch (e) {
    if (h.signal?.aborted) throw e;
    h.log(`No pude con ${v.url}: ${(e as Error).message}`);
    return { ...v, error: sinDetalle(e).slice(0, 400) };
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
}

// ── Paso 1 ──────────────────────────────────────────────────────────────────────────────────────────

export async function espiar(campanaId: string, busqueda: string, h: Herr): Promise<{ videos: number; cuentas: number }> {
  const e0 = await leerPropia(campanaId, busqueda);
  const { pedido } = e0;
  const entradas = interpretarEntradas(pedido.entradas, pedido.red);
  let e: Espia = { ...e0, estado: "buscando", error: "", cuentas: [], videos: [], huecos: null, medido: new Date().toISOString() };
  // Lo de una búsqueda anterior (cuadros) se borra: los ids v1, v2… se vuelven a usar.
  for (const f of await fs.readdir(dirEspia(campanaId)).catch(() => [] as string[])) if (/^v\d+\.jpg$/.test(f)) await fs.rm(path.join(dirEspia(campanaId), f), { force: true });
  const guardar = async (etapa: string, progreso: number) => {
    e = { ...e, etapa };
    await guardarEspia(campanaId, e);
    await h.etapa(etapa, progreso);
  };

  const ahora = Date.now() / 1000;
  const elegidos: VideoEspiado[] = [];
  let n = 0;
  const cuentas = entradas.filter((x) => x.tipo === "cuenta");
  for (const [i, c] of cuentas.entries()) {
    await guardar(`Revisando ${c.nombre} (${i + 1} de ${cuentas.length})`, 0.02 + (0.2 * i) / Math.max(1, cuentas.length));
    const metrica = METRICA[c.red];
    try {
      const pubs = await listarPerfil(c, h.signal);
      const { mediana, candidatos } = buscarDisparados(pubs, { dias: pedido.dias, ahora });
      const fila: CuentaEspiada = { nombre: c.nombre, red: c.red, publicaciones: pubs.length, mediana, metrica, disparados: candidatos.filter((x) => x.motivo === "disparado").length, error: "" };
      e.cuentas.push(fila);
      h.log(`${c.nombre}: ${pubs.length} publicaciones, mediana ${mediana} ${metrica}, ${fila.disparados} se dispararon`);
      for (const x of candidatos) {
        elegidos.push({
          id: `v${++n}`, url: x.url, cuenta: c.nombre, red: c.red, metrica, valor: x.valor, veces: x.veces, motivo: x.motivo, fecha: x.fecha,
          dicho: "", textoPublicacion: primerasFrases(x.texto, 2, 40), imagen: null, pantalla: "", plantillas: null, tipo: "", porque: "", error: "",
        });
      }
    } catch (err) {
      if (h.signal?.aborted) throw err;
      h.log(`${c.nombre}: ${(err as Error).message}`);
      const motivo = `No pude leer este perfil: ${sinDetalle(err)}`.slice(0, 300);
      e.cuentas.push({ nombre: c.nombre, red: c.red, publicaciones: 0, mediana: 0, metrica, disparados: 0, error: motivo });
    }
  }

  const deCuentas = repartir(elegidos, pedido.max);

  const sueltos: VideoEspiado[] = [];
  for (const s of entradas.filter((x) => x.tipo === "video")) {
    const base: VideoEspiado = {
      id: `v${++n}`, url: s.url, cuenta: "", red: s.red, metrica: METRICA[s.red], valor: null, veces: null, motivo: "suelto", fecha: null,
      dicho: "", textoPublicacion: "", imagen: null, pantalla: "", plantillas: null, tipo: "", porque: "", error: "",
    };
    try {
      const i = await infoSuelto(s.url, s.red, h.signal);
      sueltos.push({ ...base, url: i.url, cuenta: i.cuenta, valor: i.valor, fecha: i.fecha, metrica: i.metricaGusta ? "me gusta" : base.metrica, textoPublicacion: primerasFrases(i.texto, 2, 40) });
    } catch (err) {
      if (h.signal?.aborted) throw err;
      sueltos.push(base);
    }
  }

  e.videos = [...deCuentas, ...sueltos];
  if (!e.videos.length) {
    e = { ...e, estado: "fallo", error: e.cuentas.some((c) => c.error) ? "No pude revisar los perfiles: mira el motivo de cada uno." : "Esos perfiles no tienen videos recientes." };
    await guardarEspia(campanaId, e);
    throw new Error(e.error);
  }
  for (const [i, v] of e.videos.entries()) {
    await guardar(`Escuchando cómo empieza cada video (${i + 1} de ${e.videos.length})`, 0.25 + (0.7 * i) / e.videos.length);
    e.videos[i] = await procesarVideo(campanaId, v, h);
  }
  e = { ...e, estado: "plantillas", etapa: "Esperando a la IA para armar las plantillas" };
  await guardarEspia(campanaId, e);
  return { videos: e.videos.length, cuentas: e.cuentas.length };
}

// ── Paso 2 ──────────────────────────────────────────────────────────────────────────────────────────

export async function sacarPlantillas(campanaId: string, busqueda: string, h: Herr): Promise<{ plantillas: number }> {
  let e = await leerPropia(campanaId, busqueda);
  const utiles = e.videos.filter((v) => !v.error && (v.dicho || v.textoPublicacion || v.imagen));
  if (!utiles.length) {
    e = { ...e, estado: "fallo", error: "No pude bajar ninguno de los videos: mira el motivo de cada uno." };
    await guardarEspia(campanaId, e);
    throw new Error(e.error);
  }
  e = { ...e, estado: "plantillas", etapa: "La IA está leyendo los ganchos" };
  await guardarEspia(campanaId, e);
  await h.etapa("La IA está leyendo los ganchos", 0.1);
  const pedir = async (conImagenes: boolean) => {
    const { sistema, usuario, orden } = construirPromptPlantillas(utiles, conImagenes);
    const imagenes: string[] = [];
    for (const id of orden) {
      const v = utiles.find((x) => x.id === id)!;
      imagenes.push((await fs.readFile(path.join(dirDatos(), v.imagen!))).toString("base64"));
    }
    return pedirJson(await modeloLocal(), usuario, RespuestaPlantillas, {
      tarea: "ganchos de otras cuentas", nube: "pensar", eleccion: "anuncios", sistema, temperatura: 0.3, esperarGpu: true, signal: h.signal,
      avisar: (t) => void h.etapa(t, 0.2).catch(() => undefined),
      ...(imagenes.length ? { imagenes } : {}),
    });
  };
  let r;
  try {
    r = await pedir(true);
  } catch (err) {
    // Un modelo sin visión o una respuesta rota con imágenes: se repite sólo con el texto.
    if (h.signal?.aborted || !(err instanceof ErrorLlm) || !["respuesta-invalida", "otro", "ollama-no-responde"].includes(err.causa)) {
      e = { ...e, estado: "fallo", error: err instanceof Error ? err.message : String(err) };
      await guardarEspia(campanaId, e);
      throw err;
    }
    h.log(`Con imágenes no funcionó (${err.message}); repito sólo con el texto`);
    r = await pedir(false);
  }
  e = { ...e, estado: "listo", etapa: "", error: "", videos: aplicarPlantillas(e.videos, r.datos) };
  await guardarEspia(campanaId, e);
  return { plantillas: r.datos.videos.length };
}

// ── Lo que nadie está contando (sólo si la persona lo pide) ──────────────────────────────────────────

/** Lee lo ya encontrado más el brief propio. No cambia el estado de la búsqueda: si falla, queda como estaba. */
export async function buscarHuecos(campanaId: string, busqueda: string, h: Herr): Promise<{ temas: number; huecos: number }> {
  const e = await leerPropia(campanaId, busqueda);
  if (conTexto(e.videos).length < MINIMO_PARA_HUECOS) throw new Error(`Hacen falta al menos ${MINIMO_PARA_HUECOS} videos de los que se sepa cómo empiezan.`);
  const fila = await db.campana.findUniqueOrThrow({ where: { id: campanaId }, select: { datos: true } });
  const { marca, producto, audiencia, oferta, notas } = DatosCampana.parse(fila.datos).brief;
  const { sistema, usuario } = construirPromptHuecos(e.videos, { marca, producto, audiencia, oferta, notas });
  await h.etapa("La IA está comparando lo que cuentan", 0.2);
  const r = await pedirJson(await modeloLocal(), usuario, RespuestaHuecos, {
    tarea: "lo que nadie está contando", nube: "pensar", eleccion: "anuncios", sistema, temperatura: 0.3, esperarGpu: true, signal: h.signal,
    avisar: (t) => void h.etapa(t, 0.3).catch(() => undefined),
  });
  const huecos = armarHuecos(r.datos, e.videos);
  // Se vuelve a leer: mientras la IA pensaba pudo empezar otra búsqueda.
  await guardarEspia(campanaId, { ...(await leerPropia(campanaId, busqueda)), huecos });
  return { temas: huecos.temas.length, huecos: huecos.huecos.length };
}

/** Si el trabajo falló o se canceló, la búsqueda queda con el motivo (para que la página no espere). */
export async function marcarFallo(campanaId: string, busqueda: string, error: string): Promise<void> {
  const e = await leerEspia(campanaId).catch(() => null);
  if (e && e.busqueda === busqueda && e.estado !== "listo") await guardarEspia(campanaId, { ...e, estado: "fallo", error: error.slice(0, 600) });
}
