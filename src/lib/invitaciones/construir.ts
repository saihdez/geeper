/**
 * Disco de las invitaciones: `<GEEPER_DATA>/invitaciones/<slug>/` con `invitacion.json`, `foto.webp`,
 * `musica.mp3` y `publicar/` (lo que se sube: index.html, invitacion.ics, portada-og.jpg, qr.svg y el zip).
 * Nada de esto usa la GPU: ffmpeg en CPU para la foto y el audio, Chrome headless para la portada.
 */
import { rutaSonidoLibre, sonidoLibre } from "@/lib/audio-libre";
import { randomBytes } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { zipSync } from "fflate";
import { renderSVG } from "uqr";
import { escribirAtomico } from "../archivos";
import { correr } from "../proceso";
import { CACHE_HF, dirDatos, FFMPEG } from "../rutas";
import { TIPOS_INFO } from "./catalogo";
import { estiloDe } from "./estilo";
import { asegurarContraste, Tema } from "./tema";
import { basesDe, compilar, esc, iniciales, retoquesVigentes, titulos, VERSION_PAGINA, vistaPreviaQr } from "./compilar";
import { instanteUTC, textosFecha } from "./calendario";
import { leerEnlaceMusica, resolverEnlaceMusica } from "./enlaces";
import { Entrada, fechaPasada, Invitacion, normalizarUrlPublica, Retoques, Seccion, SLUG, type EstiloId, type Movimiento } from "./esquema";
import { z } from "zod";
import { AjustesFoto, aplicarAjustesFoto, copiarElegida, dirPropuestas, FONDO_BORROSO, FOTO_ORIGINAL, guardarFigurasEfecto, hacerFondoBorroso, NOMBRE_PROPUESTA, pngQrBase, ponerFondo } from "./imagenes";
import { asegurarFoto } from "../polyhaven";
import { cambiosDesdeAvnac, disenoAvnac, leerDisenoAvnac, nombreArchivoAvnac } from "./avnac";
import { abrirAvnac } from "../avnac";
import { SISTEMA } from "../plataforma";
import { spawn } from "node:child_process";
import type { Donde } from "../ventana-integrada";
import { anotarNegocio } from "../pertenencia";

export const ARCHIVOS_PUBLICOS = ["index.html", "invitacion.ics", "portada-og.jpg", "qr.svg", "qr.png", "invitacion.zip"] as const;
export const EXT_FOTO = new Set([".jpg", ".jpeg", ".png", ".webp", ".heic", ".avif"]);
export const EXT_AUDIO = new Set([".mp3", ".m4a", ".aac", ".wav", ".ogg", ".opus", ".flac"]);
const MAX_FOTO = 25 * 1024 ** 2;
const MAX_AUDIO = 40 * 1024 ** 2;
/** Límites de peso de la página (docs/INVITACIONES.md §3). */
export const PESO_MAX = { sinAudio: 1.5 * 1024 ** 2, conAudio: 5 * 1024 ** 2 };

export const dirInvitaciones = () => path.join(dirDatos(), "invitaciones");
export function dirInvitacion(slug: string): string {
  if (!SLUG.test(slug)) throw new Error("Invitación no encontrada");
  return path.join(dirInvitaciones(), slug);
}

export function slugNuevo(tipo: string, nombres: string): string {
  const base = `${tipo}-${nombres}`.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50);
  return `${base || "invitacion"}-${randomBytes(3).toString("hex")}`;
}

export async function leerInvitacion(slug: string): Promise<Invitacion> {
  const crudo = await fs.readFile(path.join(dirInvitacion(slug), "invitacion.json"), "utf8").catch(() => {
    throw new Error("Invitación no encontrada");
  });
  return Invitacion.parse(JSON.parse(crudo));
}

export interface ResumenInvitacion {
  slug: string;
  nombres: string;
  tipo: string;
  fecha: string;
  plantilla: EstiloId;
  /** Para la miniatura de la lista. */
  colores: { fondo: string; sello: string };
  tema?: string;
  publicada: boolean;
  actualizada: string;
}

export async function listarInvitaciones(): Promise<ResumenInvitacion[]> {
  const nombres = await fs.readdir(dirInvitaciones()).catch(() => [] as string[]);
  const out: ResumenInvitacion[] = [];
  for (const n of nombres) {
    if (!SLUG.test(n)) continue;
    try {
      const i = await leerInvitacion(n);
      out.push({ slug: i.slug, nombres: i.nombres, tipo: TIPOS_INFO[i.tipo].nombre, fecha: i.fecha, plantilla: i.plantilla, colores: { fondo: estiloDe(i).colores.fondo, sello: estiloDe(i).colores.sello }, tema: i.plantilla === "tema" ? i.tema?.nombre : undefined, publicada: !!i.urlPublica, actualizada: i.actualizada });
    } catch {
      /* carpeta a medias o de otra versión: se ignora */
    }
  }
  return out.sort((a, b) => b.actualizada.localeCompare(a.actualizada));
}

export async function borrarInvitacion(slug: string): Promise<void> {
  await fs.rm(dirInvitacion(slug), { recursive: true, force: true });
}

// ── Letras ───────────────────────────────────────────────────────────────────────────────────────

/** Chrome reciente: Google Fonts sólo manda woff2 a navegadores que lo entienden. */
const UA_WOFF2 = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

/** Bloques `@font-face` del subconjunto latino (cubre á, é, ñ, ¿, ¡) de una hoja de Google Fonts. */
export function bloquesLatinos(cssGoogle: string): { css: string; url: string }[] {
  const out: { css: string; url: string }[] = [];
  const re = /\/\*\s*([a-z-]+)\s*\*\/\s*(@font-face\s*{[^}]*})/g;
  for (let m = re.exec(cssGoogle); m; m = re.exec(cssGoogle)) {
    if (m[1] !== "latin") continue;
    const url = /url\((https:\/\/fonts\.gstatic\.com\/[^)]+\.woff2)\)/.exec(m[2]!)?.[1];
    if (url) out.push({ css: m[2]!, url });
  }
  return out;
}

/** Hoja de Google Fonts de una familia; si no tiene esos pesos o cursivas, se pide más sencilla. */
async function hojaGoogle(familia: string, variantes: string[], signal: AbortSignal): Promise<string> {
  for (const v of variantes) {
    const url = `https://fonts.googleapis.com/css2?family=${familia.replace(/ /g, "+")}${v}&display=swap`;
    const r = await fetch(url, { headers: { "user-agent": UA_WOFF2 }, signal });
    if (r.ok) return r.text();
  }
  throw new Error(`sin la letra ${familia}`);
}

/** `@font-face` de una familia con sus woff2 en base64, guardado en caché por familia. */
async function fuenteFamilia(familia: string, variantes: string[], signal: AbortSignal): Promise<string> {
  const cache = path.join(dirDatos(), "_cache", "fuentes-invitaciones", `${familia.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.css`);
  const guardada = await fs.readFile(cache, "utf8").catch(() => null);
  if (guardada) return guardada;
  const bloques = bloquesLatinos(await hojaGoogle(familia, variantes, signal));
  if (!bloques.length) throw new Error("sin letras");
  let css = "";
  for (const b of bloques) {
    const r = await fetch(b.url, { signal });
    if (!r.ok) throw new Error(`letra ${r.status}`);
    const b64 = Buffer.from(await r.arrayBuffer()).toString("base64");
    css += b.css.replace(/src:[^;]+;/, `src:url(data:font/woff2;base64,${b64}) format('woff2');`);
  }
  await escribirAtomico(cache, css);
  return css;
}

/** Las dos letras del estilo en base64. "" si no hay internet (quedan las del sistema, con aviso). */
export async function fuentesDe(letras: { titulos: string; texto: string }, op: { signal?: AbortSignal } = {}): Promise<{ css: string; aviso?: string }> {
  if (process.env.VITEST && !process.env.GEEPER_INVITACIONES_FUENTES) return { css: "" };
  const signal = op.signal ?? AbortSignal.timeout(30_000);
  try {
    const titulos = await fuenteFamilia(letras.titulos, [""], signal);
    const texto = letras.texto === letras.titulos ? "" : await fuenteFamilia(letras.texto, [":ital,wght@0,400;0,600;1,400", ":wght@400;600", ""], signal);
    return { css: titulos + texto };
  } catch {
    return { css: "", aviso: "No se pudieron bajar las letras del estilo (¿sin internet?): se usaron las del sistema. Vuelve a guardar con internet para tenerlas." };
  }
}

// ── Foto y música ────────────────────────────────────────────────────────────────────────────────

async function guardarSubida(archivo: File, permitidas: Set<string>, max: number, que: string): Promise<string> {
  const ext = path.extname(archivo.name).toLowerCase();
  if (!permitidas.has(ext)) throw new Error(`Formato de ${que} no admitido (${ext || "sin extensión"}).`);
  if (!archivo.size) throw new Error(`El archivo de ${que} está vacío.`);
  if (archivo.size > max) throw new Error(`El archivo de ${que} pasa de ${Math.round(max / 1024 ** 2)} MB.`);
  const tmp = path.join(os.tmpdir(), `geeper-inv-${randomBytes(6).toString("hex")}${ext}`);
  await fs.writeFile(tmp, Buffer.from(await archivo.arrayBuffer()));
  return tmp;
}

/** Foto de portada: hasta 1080 px de ancho, WebP. */
export async function procesarFoto(archivo: File, destino: string): Promise<void> {
  const tmp = await guardarSubida(archivo, EXT_FOTO, MAX_FOTO, "foto");
  try {
    const r = await correr(FFMPEG, ["-y", "-v", "error", "-i", tmp, "-frames:v", "1", "-vf", "scale='min(1080,iw)':-2", "-c:v", "libwebp", "-quality", "80", destino], { timeout: 60_000, permitirFallo: true });
    if (r.codigo !== 0) throw new Error("No se pudo leer la foto. Prueba con un JPG o PNG.");
  } finally {
    await fs.rm(tmp, { force: true });
  }
}

/** Canción propia: 90 s desde `inicio`, mp3 96 kbps con fundido de entrada y salida. */
export async function procesarAudio(archivo: File, destino: string, inicio = 0): Promise<void> {
  const tmp = await guardarSubida(archivo, EXT_AUDIO, MAX_AUDIO, "audio");
  try {
    const r = await correr(FFMPEG, ["-y", "-v", "error", "-ss", String(Math.max(0, inicio)), "-i", tmp, "-vn", "-t", "90", "-af", "afade=t=in:d=1.5,afade=t=out:st=87:d=3", "-ac", "2", "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "96k", destino], { timeout: 120_000, permitirFallo: true });
    if (r.codigo !== 0) throw new Error("No se pudo leer el audio. Prueba con un MP3.");
  } finally {
    await fs.rm(tmp, { force: true });
  }
}

/** Una canción de las que trae Geeper, repetida hasta 90 s, como `musica.mp3`. */
export async function usarMusicaLibre(id: string, destino: string): Promise<void> {
  const s = sonidoLibre(id);
  if (!s || s.tipo !== "musica") throw new Error("Esa canción no está en Geeper. Elige otra de la lista.");
  const r = await correr(FFMPEG, ["-y", "-v", "error", "-stream_loop", "-1", "-i", rutaSonidoLibre(s), "-t", "90", "-af", "afade=t=in:d=1.5,afade=t=out:st=87:d=3", "-ac", "2", "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "96k", destino], { timeout: 120_000, permitirFallo: true });
  if (r.codigo !== 0) throw new Error("No se pudo preparar la canción. Elige otra o vuelve a intentar.");
}

// ── Guardar y construir ──────────────────────────────────────────────────────────────────────────

export interface Subidas {
  foto?: File | null;
  audio?: File | null;
  audioInicio?: number;
  quitarFoto?: boolean;
  quitarAudio?: boolean;
  permisoAudio?: boolean;
  /** Id de una canción de audio-libre/: no pide permiso. */
  musicaLibre?: string;
}

/** Crea (sin `slug`) o actualiza una invitación y la vuelve a construir. */
export async function guardarInvitacion(entrada: unknown, subidas: Subidas, slug?: string, extra: { formulario?: string } = {}): Promise<{ inv: Invitacion; avisos: string[] }> {
  const e = Entrada.parse(entrada);
  const previa = slug ? await leerInvitacion(slug) : null;
  if (!previa && fechaPasada(e.fecha, e.zona)) throw new Error("La fecha del evento ya pasó.");
  const id = previa?.slug ?? slugNuevo(e.tipo, e.nombres);
  const original = dirInvitacion(id);
  await fs.mkdir(dirInvitaciones(), { recursive: true });
  const dir = await fs.mkdtemp(path.join(dirInvitaciones(), ".edicion-"));
  try {
    // Solo se intercambian los archivos de esta edición. Las propuestas y los otros recursos
    // pueden seguir llegando a su carpeta mientras se está convirtiendo la foto o el audio.
    if (previa) await fs.cp(original, dir, {
      recursive: true,
      filter: (src) => path.relative(original, src) !== "publicar",
    });
    const resultado = await prepararEdicion(dir, e, id, previa, subidas, extra);
    if (!previa) {
      await fs.rename(dir, original);
      anotarNegocio(`invitaciones:${id}`);
    } else await aplicarEdicionPreparada(original, dir, previa.actualizada);
    return resultado;
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

async function aplicarEdicionPreparada(original: string, dir: string, revision: string) {
  const rescate = path.join(original, ".guardando");
  try {
    await fs.mkdir(rescate);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") throw new Error("Hay un guardado pendiente. Espera a que termine antes de volver a guardar.");
    throw error;
  }
  const deshacer: (() => Promise<void>)[] = [];
  try {
    const actual = await leerInvitacion(path.basename(original));
    if (actual.actualizada !== revision) throw new Error("La invitación cambió. Revisa la última versión antes de guardar.");
    for (const nombre of ["musica.mp3", "foto.webp", FOTO_ORIGINAL, "publicar", "invitacion.json"]) {
      const viejo = path.join(/* turbopackIgnore: true */ original, nombre);
      const copia = path.join(rescate, nombre);
      const nuevo = path.join(/* turbopackIgnore: true */ dir, nombre);
      if (existsSync(viejo)) {
        await fs.rename(viejo, copia);
        deshacer.push(() => fs.rename(copia, viejo));
      }
      if (existsSync(nuevo)) {
        await fs.rename(nuevo, viejo);
        deshacer.push(() => fs.rename(viejo, nuevo));
      }
    }
  } catch (error) {
    // Si el disco falla también al recuperar, no eliminar el rescate.
    for (const restaurar of deshacer.reverse()) await restaurar();
    await fs.rmdir(rescate);
    throw error;
  }
  await fs.rm(rescate, { recursive: true, force: true });
}

async function prepararEdicion(dir: string, e: ReturnType<typeof Entrada.parse>, id: string, previa: Invitacion | null, subidas: Subidas, extra: { formulario?: string }) {
  let musica: Invitacion["musica"] = previa?.musica.tipo === "archivo" && !subidas.quitarAudio ? previa.musica : { tipo: "ninguna" };
  if (subidas.musicaLibre) {
    await usarMusicaLibre(subidas.musicaLibre, path.join(dir, "musica.mp3"));
    musica = { tipo: "archivo", archivo: "musica.mp3" };
  } else if (subidas.audio) {
    if (!subidas.permisoAudio) throw new Error("Marca que tienes permiso para usar ese audio (música propia, libre o con licencia).");
    await procesarAudio(subidas.audio, path.join(dir, "musica.mp3"), subidas.audioInicio);
    musica = { tipo: "archivo", archivo: "musica.mp3" };
  } else if (e.musicaEnlace && musica.tipo !== "archivo") {
    const m = await resolverEnlaceMusica(e.musicaEnlace);
    if (!m) throw new Error("No reconozco ese enlace de música. Pega el enlace de una canción de Spotify (Compartir → Copiar enlace) o de un video de YouTube.");
    musica = m;
  }
  if (musica.tipo !== "archivo") await fs.rm(path.join(dir, "musica.mp3"), { force: true });

  let foto = previa?.foto && !subidas.quitarFoto ? previa.foto : undefined;
  if (subidas.foto) {
    await procesarFoto(subidas.foto, path.join(dir, "foto.webp"));
    await fs.copyFile(path.join(dir, "foto.webp"), path.join(dir, FOTO_ORIGINAL));
    foto = "foto.webp";
  }
  if (!foto) {
    await fs.rm(path.join(dir, "foto.webp"), { force: true });
    await fs.rm(path.join(dir, FOTO_ORIGINAL), { force: true });
  }

  function armarInvitacion() {
    const ahora = new Date().toISOString();
    const musicaLibre = musica.tipo === "archivo" ? (subidas.musicaLibre ?? (subidas.audio ? undefined : previa?.musicaLibre)) : undefined;
    const { plantilla, musicaEnlace, tema, ...resto } = e;
    if (plantilla === "tema" && !tema) throw new Error("Falta diseñar el tema: escribe tu idea y toca «Diseñar mi tema», o elige uno de los estilos.");
    return Invitacion.parse({
      ...resto,
      version: 1,
      slug: id,
      creada: previa?.creada ?? ahora,
      actualizada: ahora,
      plantilla: plantilla ?? TIPOS_INFO[e.tipo].plantilla,
      tema: plantilla === "tema" && tema ? { ...tema, colores: asegurarContraste(tema.colores) } : undefined,
      musica,
      musicaLibre,
      musicaEnlace: musica.tipo === "spotify" || musica.tipo === "youtube" ? musicaEnlace : undefined,
      foto,
      fondo: previa?.fondo,
      efectoPropio: previa?.efectoPropio,
      urlPublica: previa?.urlPublica,
      netlify: previa?.netlify,
      qrArte: previa?.qrArte,
      vistaPrevia: previa?.vistaPrevia,
      retoques: previa?.retoques,
      ocultas: previa?.ocultas,
      formulario: extra.formulario ?? previa?.formulario,
    });
  }

  const armada = armarInvitacion();
  // Los textos corregidos a mano siguen, salvo los de un dato que acaba de cambiar.
  const { vigentes, viejos } = retoquesVigentes(armada);
  const inv = Invitacion.parse({ ...armada, retoques: Object.keys(vigentes).length ? vigentes : undefined });
  await escribirAtomico(path.join(dir, "invitacion.json"), JSON.stringify(inv, null, 2));
  const avisos = await construir(inv, { dir });
  if (viejos.length) avisos.unshift(`Cambiaste datos que habías corregido a mano (${viejos.length === 1 ? "1 texto" : `${viejos.length} textos`}): ahí quedó el texto nuevo. Si quieres, vuelve a «Corregir a mano».`);
  return { inv, avisos };
}

/** Datos de ejemplo para la vista previa mientras el formulario está a medio llenar. */
function borradorConDefectos(entrada: unknown): Record<string, unknown> {
  const d = (entrada && typeof entrada === "object" ? entrada : {}) as Record<string, unknown>;
  const lleno = (v: unknown) => (typeof v === "string" ? v.trim() !== "" : v !== undefined && v !== null);
  const dentroDe30 = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
  const lugar = (d.lugar && typeof d.lugar === "object" ? d.lugar : {}) as Record<string, unknown>;
  return {
    ...Object.fromEntries(Object.entries(d).filter(([, v]) => lleno(v))),
    tipo: lleno(d.tipo) ? d.tipo : "boda",
    nombres: lleno(d.nombres) ? d.nombres : "Tus nombres",
    fecha: lleno(d.fecha) ? d.fecha : dentroDe30,
    hora: lleno(d.hora) ? d.hora : "18:00",
    zona: lleno(d.zona) ? d.zona : "America/Mexico_City",
    lugar: { ...lugar, nombre: lleno(lugar.nombre) ? lugar.nombre : "Tu lugar", mapa: lleno(lugar.mapa) ? lugar.mapa : undefined, waze: lleno(lugar.waze) ? lugar.waze : undefined },
    whatsapp: typeof d.whatsapp === "string" && d.whatsapp.replace(/\D/g, "").length >= 8 ? d.whatsapp : "520000000000",
  };
}

/** HTML de la invitación tal como va, sin guardar nada (sin foto ni audio propio). */
export async function vistaPrevia(entrada: unknown): Promise<string> {
  const e = Entrada.parse(borradorConDefectos(entrada));
  const { plantilla, musicaEnlace, tema, ...resto } = e;
  const musica = (musicaEnlace && leerEnlaceMusica(musicaEnlace)) || { tipo: "ninguna" as const };
  const usaTema = plantilla === "tema" && !!tema;
  const inv = Invitacion.parse({
    ...resto, version: 1, slug: "vista-previa", creada: "", actualizada: "",
    plantilla: usaTema ? "tema" : plantilla && plantilla !== "tema" ? plantilla : TIPOS_INFO[e.tipo].plantilla,
    tema: usaTema ? { ...tema, colores: asegurarContraste(tema.colores) } : undefined,
    musica,
  });
  const fuentes = await fuentesDe(estiloDe(inv).letras);
  return compilar(inv, { fuentesCss: fuentes.css }).html;
}

/** Guarda la dirección donde quedó publicada y reconstruye (QR y vista previa con la URL absoluta). */
export async function ponerUrlPublica(slug: string, url: string | null): Promise<{ inv: Invitacion; avisos: string[] }> {
  const previa = await leerInvitacion(slug);
  const limpia = url ? normalizarUrlPublica(url) : undefined;
  const avisos: string[] = [];
  if (url && limpia !== url.trim()) avisos.push(`Corregí la dirección: la que pegaste era la del panel de Netlify. Tu invitación está en ${limpia}`);
  // Un QR con dibujo lleva la dirección vieja adentro: con otra dirección ya no sirve.
  const qrArte = previa.qrArte && previa.qrArte.url === limpia ? previa.qrArte : undefined;
  if (previa.qrArte && !qrArte) {
    await fs.rm(path.join(dirInvitacion(slug), "qr-arte.png"), { force: true });
    avisos.push("Cambió la dirección: el QR con dibujo llevaba la anterior. Crea uno nuevo.");
  }
  // Otra dirección puede ser otro sitio: el sitio de Netlify guardado sólo sigue si la dirección no cambió
  // (publicarInvitacionNetlify lo vuelve a poner cuando es él quien la cambia).
  const netlify = limpia === previa.urlPublica ? previa.netlify : undefined;
  const inv = Invitacion.parse({ ...previa, urlPublica: limpia, netlify, qrArte, actualizada: new Date().toISOString() });
  await escribirAtomico(path.join(dirInvitacion(slug), "invitacion.json"), JSON.stringify(inv, null, 2));
  return { inv, avisos: [...avisos, ...(await construir(inv))] };
}

/** Usa figuras dibujadas con IA como efecto del sobre (y lo deja elegido). */
export async function usarEfectoPropio(slug: string, p: { archivos: string[]; descripcion: string; movimiento: Movimiento }): Promise<{ inv: Invitacion; avisos: string[] }> {
  const previa = await leerInvitacion(slug);
  const figuras = await guardarFigurasEfecto(dirInvitacion(slug), p.archivos);
  const inv = Invitacion.parse({
    ...previa,
    efectoSobre: "propio",
    efectoPropio: { descripcion: p.descripcion.slice(0, 300), movimiento: p.movimiento, figuras },
    actualizada: new Date().toISOString(),
  });
  await escribirAtomico(path.join(dirInvitacion(slug), "invitacion.json"), JSON.stringify(inv, null, 2));
  return { inv, avisos: await construir(inv) };
}

/** Vuelve al escenario dibujado (siluetas): quita el fondo realista. */
export async function quitarFondo(slug: string): Promise<{ inv: Invitacion; avisos: string[] }> {
  const previa = await leerInvitacion(slug);
  const inv = Invitacion.parse({ ...previa, fondo: undefined, actualizada: new Date().toISOString() });
  await escribirAtomico(path.join(dirInvitacion(slug), "invitacion.json"), JSON.stringify(inv, null, 2));
  await fs.rm(path.join(dirInvitacion(slug), "fondo.webp"), { force: true });
  await fs.rm(path.join(dirInvitacion(slug), FONDO_BORROSO), { force: true });
  return { inv, avisos: await construir(inv) };
}

/** Imagen del enlace en WhatsApp: la portada o el QR con dibujo. Rehace la página y la imagen. */
export async function ponerVistaPrevia(slug: string, vistaPrevia: "sobre" | "portada" | "qr"): Promise<{ inv: Invitacion; avisos: string[] }> {
  const previa = await leerInvitacion(slug);
  const inv = Invitacion.parse({ ...previa, vistaPrevia, actualizada: new Date().toISOString() });
  await escribirAtomico(path.join(dirInvitacion(slug), "invitacion.json"), JSON.stringify(inv, null, 2));
  return { inv, avisos: await construir(inv) };
}

/** Usa una propuesta de IA: la foto del sobre o el QR con dibujo. */
export async function usarPropuesta(slug: string, archivo: string): Promise<{ inv: Invitacion; avisos: string[] }> {
  const previa = await leerInvitacion(slug);
  const que = archivo.startsWith("qr-") ? "qr" : archivo.startsWith("fondo-") ? "fondo" : "foto";
  if (que === "qr" && !previa.urlPublica) throw new Error("Primero guarda la dirección donde quedó publicada.");
  await copiarElegida(dirInvitacion(slug), archivo, que);
  const inv = Invitacion.parse({
    ...previa,
    ...(que === "foto" ? { foto: "foto.webp" } : que === "fondo" ? { fondo: "fondo.webp" } : { qrArte: { archivo: "qr-arte.png", url: previa.urlPublica! } }),
    actualizada: new Date().toISOString(),
  });
  await escribirAtomico(path.join(dirInvitacion(slug), "invitacion.json"), JSON.stringify(inv, null, 2));
  return { inv, avisos: await construir(inv) };
}

/** Usa una foto real de Poly Haven («<lugar>/<foto>») como fondo de toda la página: se baja una vez y no usa la tarjeta. */
export async function usarFotoLugar(slug: string, foto: string): Promise<{ inv: Invitacion; avisos: string[] }> {
  const previa = await leerInvitacion(slug);
  const origen = await asegurarFoto(foto);
  await ponerFondo(origen, dirInvitacion(slug), { vertical: true });
  const inv = Invitacion.parse({ ...previa, fondo: "fondo.webp", actualizada: new Date().toISOString() });
  await escribirAtomico(path.join(dirInvitacion(slug), "invitacion.json"), JSON.stringify(inv, null, 2));
  return { inv, avisos: await construir(inv) };
}

export const CambiosMano = z.object({
  /** clave → texto escrito a mano. Un texto vacío o igual al de Geeper quita el retoque. */
  textos: z.record(z.string(), z.string().max(1200)),
  ocultas: z.array(Seccion),
});

/** Guarda lo corregido a mano sobre la página terminada y la vuelve a construir. */
export async function guardarCambiosMano(slug: string, cambios: z.input<typeof CambiosMano>): Promise<{ inv: Invitacion; avisos: string[] }> {
  const c = CambiosMano.parse(cambios);
  const previa = await leerInvitacion(slug);
  const bases = basesDe(previa);
  const retoques: Retoques = { ...retoquesVigentes(previa).vigentes };
  for (const [clave, texto] of Object.entries(c.textos)) {
    const base = bases[clave];
    if (base === undefined) continue; // un texto que ya no está en la página
    const limpio = texto.replace(/\r\n?/g, "\n").replace(/[ \t]+\n/g, "\n").trim();
    if (!limpio || limpio === base) delete retoques[clave];
    else retoques[clave] = { texto: limpio, base };
  }
  const inv = Invitacion.parse({
    ...previa,
    retoques: Object.keys(Retoques.parse(retoques)).length ? retoques : undefined,
    ocultas: c.ocultas.length ? [...new Set(c.ocultas)] : undefined,
    actualizada: new Date().toISOString(),
  });
  await escribirAtomico(path.join(dirInvitacion(slug), "invitacion.json"), JSON.stringify(inv, null, 2));
  return { inv, avisos: await construir(inv) };
}

/** Letras, foto y audio de la invitación, listos para `compilar`. */
async function recursosDe(inv: Invitacion, dir = dirInvitacion(inv.slug)) {
  const fuentes = await fuentesDe(estiloDe(inv).letras);
  const fotoB64 = inv.foto ? (await fs.readFile(path.join(dir, inv.foto))).toString("base64") : undefined;
  const fondoB64 = inv.fondo && existsSync(path.join(dir, inv.fondo)) ? (await fs.readFile(path.join(dir, inv.fondo))).toString("base64") : undefined;
  let fondoBorrosoB64: string | undefined;
  if (fondoB64) {
    // Los fondos elegidos antes de que existiera la copia borrosa: se hace ahora (sin GPU, ffmpeg).
    const borroso = path.join(dir, FONDO_BORROSO);
    if (!existsSync(borroso)) await hacerFondoBorroso(path.join(dir, inv.fondo!), borroso).catch(() => {});
    if (existsSync(borroso)) fondoBorrosoB64 = (await fs.readFile(borroso)).toString("base64");
  }
  const musicaB64 = inv.musica.tipo === "archivo" ? (await fs.readFile(path.join(dir, "musica.mp3"))).toString("base64") : undefined;
  const figurasB64: string[] = [];
  for (const f of inv.efectoSobre === "propio" ? (inv.efectoPropio?.figuras ?? []) : []) {
    if (existsSync(path.join(dir, f))) figurasB64.push((await fs.readFile(path.join(dir, f))).toString("base64"));
  }
  return { fuentes, fotoB64, fondoB64, fondoBorrosoB64, figurasB64, musicaB64 };
}

/** La página en modo «Corregir a mano» (sin audio: no hace falta para escribir). */
export async function htmlEditor(slug: string): Promise<string> {
  const inv = await leerInvitacion(slug);
  const { fuentes, fotoB64, fondoB64, fondoBorrosoB64, figurasB64 } = await recursosDe(inv);
  return compilar(inv, { fuentesCss: fuentes.css, fotoB64, fondoB64, fondoBorrosoB64, figurasB64 }, Date.now(), { editor: true }).html;
}

/** La invitación como diseño de Avnac Studio, con la foto y el QR adentro (avnac.ts). */
export async function archivoAvnac(slug: string): Promise<{ nombre: string; contenido: string }> {
  const inv = await leerInvitacion(slug);
  const dir = dirInvitacion(slug);
  const fotoB64 = inv.foto ? (await fs.readFile(path.join(dir, inv.foto))).toString("base64") : undefined;
  const qr = path.join(dir, "publicar", "qr.png");
  const qrB64 = inv.urlPublica && existsSync(qr) ? (await fs.readFile(qr)).toString("base64") : undefined;
  return { nombre: nombreArchivoAvnac(inv), contenido: JSON.stringify(disenoAvnac(inv, { fotoB64, qrB64 })) };
}

/**
 * Deja el diseño en la carpeta «Avnac» de los datos de Geeper (fácil de encontrar desde «Import» de Avnac),
 * abre Avnac Studio si está instalada y muestra el archivo en el explorador. Devuelve qué se pudo hacer.
 */
export async function abrirEnAvnac(slug: string, donde: Donde = "dentro"): Promise<{ archivo: string; abierta: boolean; dentro?: boolean; motivo?: string }> {
  const { nombre, contenido } = await archivoAvnac(slug);
  const carpeta = path.join(dirDatos(), "Avnac");
  await fs.mkdir(carpeta, { recursive: true });
  const ruta = path.join(carpeta, nombre);
  await escribirAtomico(ruta, contenido);
  try {
    const a = await abrirAvnac(donde);
    // Dentro de Geeper no se abre otra ventana: el archivo se trae con «Import workspace» de Avnac.
    if (a.donde === "ventana") mostrarEnCarpeta(ruta);
    return { archivo: nombre, abierta: true, ...(a.donde === "dentro" ? { dentro: true } : a.motivo ? { motivo: a.motivo } : {}) };
  } catch (e) {
    return { archivo: nombre, abierta: false, motivo: e instanceof Error ? e.message : String(e) };
  }
}

/** Carpeta donde Avnac guarda sus diseños: `<UserConfigDir>/avnac-studio/documents` (os.UserConfigDir de Go). */
export function dirDocumentosAvnac(): string {
  const base = SISTEMA === "windows" ? (process.env.APPDATA ?? path.join(os.homedir(), "AppData", "Roaming"))
    : SISTEMA === "mac" ? path.join(os.homedir(), "Library", "Application Support")
    : (process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), ".config"));
  return path.join(base, "avnac-studio", "documents");
}

const comparable = (s: string) => s.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * El diseño de esta invitación tal como quedó en Avnac: el de su lista con el nombre del archivo que armó
 * Geeper (Avnac lo nombra así al importarlo), el más reciente. Lee `pages.json` (todas las páginas; es lo
 * que Avnac toma como cierto) y, si no está, la página de `document.json`.
 */
export async function buscarEnAvnac(inv: Invitacion): Promise<unknown> {
  const raiz = dirDocumentosAvnac();
  const buscado = comparable(nombreArchivoAvnac(inv).replace(/\.workspace\.avnac$/, ""));
  let mejor: { dir: string; cuando: number } | null = null;
  for (const id of await fs.readdir(raiz).catch(() => [] as string[])) {
    const meta = await fs.readFile(path.join(raiz, id, "meta.json"), "utf8").then((t) => JSON.parse(t) as { name?: string; updatedAt?: number }, () => null);
    const nombre = comparable(meta?.name ?? "");
    if (!nombre || !(nombre === buscado || nombre.startsWith(`${buscado} `) || nombre.startsWith(`${buscado}-`))) continue;
    const cuando = meta?.updatedAt ?? 0;
    if (!mejor || cuando > mejor.cuando) mejor = { dir: path.join(raiz, id), cuando };
  }
  if (!mejor) throw new Error(`No encontré «${nombreArchivoAvnac(inv).replace(/\.workspace\.avnac$/, "")}» en Avnac Studio. Si ya lo importaste y le cambiaste el nombre, expórtalo desde Avnac (Export, como .avnac) y súbelo aquí.`);
  const paginas = await fs.readFile(path.join(mejor.dir, "pages.json"), "utf8").catch(() => "");
  if (paginas.trim()) return JSON.parse(paginas);
  const registro = JSON.parse(await fs.readFile(path.join(mejor.dir, "document.json"), "utf8")) as { document?: unknown };
  return registro.document;
}

/** Qué se trajo de Avnac, en palabras para la persona. */
export interface ResultadoAvnac {
  cambios: string[];
  avisos: string[];
}

/**
 * Pasa a la página interactiva lo que se cambió en Avnac: textos, partes borradas, colores, letras y la foto
 * del sobre. Sin `raw`, lo lee de la carpeta de Avnac (`buscarEnAvnac`). Colores y letras quedan en el tema
 * de la invitación (si tenía un estilo fijo, se vuelve un tema con esos colores).
 */
export async function traerDeAvnac(slug: string, raw?: unknown): Promise<ResultadoAvnac> {
  const previa = await leerInvitacion(slug);
  const dir = dirInvitacion(slug);
  const paginas = leerDisenoAvnac(raw === undefined ? await buscarEnAvnac(previa) : raw);
  if (!paginas?.length) throw new Error("Ese archivo no es un diseño de Avnac Studio. Expórtalo desde Avnac (Export, como .avnac) y vuelve a intentar.");
  const fotoActual = previa.foto ? (await fs.readFile(path.join(dir, previa.foto))).toString("base64") : undefined;
  const c = cambiosDesdeAvnac(previa, paginas, fotoActual);
  const cambios: string[] = [];
  let inv = previa;

  if (Object.keys(c.colores).length || c.letras.titulos || c.letras.texto) {
    const e = estiloDe(inv);
    const base = inv.plantilla === "tema" && inv.tema ? inv.tema
      : Tema.parse({ idea: "", nombre: "Mi diseño", colores: e.colores, letras: e.letras, adorno: e.adorno, particulas: e.particulas, fondo: e.fondo, textos: {} });
    const colores = { ...base.colores, ...c.colores, ...(c.colores.fondo ? { fondo2: c.colores.fondo } : {}) };
    const tema = Tema.parse({ ...base, colores: asegurarContraste(colores), letras: { ...base.letras, ...c.letras } });
    inv = Invitacion.parse({ ...inv, plantilla: "tema", tema });
    if (Object.keys(c.colores).length) cambios.push("los colores");
    if (c.letras.titulos) cambios.push(`la letra de los títulos (${c.letras.titulos})`);
    if (c.letras.texto) cambios.push(`la letra del texto (${c.letras.texto})`);
  }
  if (c.foto) {
    const [, tipo, datos] = /^data:image\/([a-z]+);base64,(.*)$/s.exec(c.foto)!;
    await procesarFoto(new File([Buffer.from(datos!, "base64")], `avnac.${tipo === "jpeg" ? "jpg" : tipo}`), path.join(dir, "foto.webp"));
    await fs.copyFile(path.join(dir, "foto.webp"), path.join(dir, FOTO_ORIGINAL));
    inv = Invitacion.parse({ ...inv, foto: "foto.webp" });
    cambios.push("la foto del sobre");
  }
  if (inv !== previa) await escribirAtomico(path.join(dir, "invitacion.json"), JSON.stringify({ ...inv, actualizada: new Date().toISOString() }, null, 2));

  const ocultas = [...new Set([...(inv.ocultas ?? []), ...c.ocultas])] as z.infer<typeof Seccion>[];
  const nTextos = Object.keys(c.textos).length;
  if (nTextos) cambios.unshift(nTextos === 1 ? "1 texto" : `${nTextos} textos`);
  if (c.ocultas.length) cambios.push(`se ocultó: ${c.ocultas.map((o) => NOMBRE_PARTE[o] ?? o).join(", ")}`);
  const { avisos } = await guardarCambiosMano(slug, { textos: c.textos, ocultas });
  return { cambios, avisos: [...c.avisos, ...avisos] };
}

const NOMBRE_PARTE: Record<string, string> = { mensaje: "el mensaje", fecha: "la fecha", cuenta: "la cuenta atrás", lugar: "la ubicación", dress: "el código de vestimenta", rsvp: "la confirmación", regalos: "los regalos", comparte: "el hashtag" };

/** Abre la carpeta del archivo con el archivo marcado (Windows) o la carpeta (Linux/macOS), sin esperar. */
function mostrarEnCarpeta(ruta: string) {
  const [cmd, args] = SISTEMA === "windows" ? ["explorer.exe", [`/select,${ruta}`]] : SISTEMA === "mac" ? ["open", ["-R", ruta]] : ["xdg-open", [path.dirname(ruta)]];
  try {
    const h = spawn(cmd, args, { detached: true, stdio: "ignore", windowsHide: false });
    h.on("error", () => {});
    h.unref();
  } catch {
    /* sin explorador (servidor sin escritorio): queda el archivo */
  }
}

/**
 * Ajusta la foto del sobre (encuadre, luz, contraste, color): de una propuesta (`archivo`) o de la que ya
 * tiene la invitación (desde su original, para que los ajustes no se acumulen).
 */
export async function ajustarFoto(slug: string, pedido: { archivo?: string; ajustes: unknown }): Promise<{ inv: Invitacion; avisos: string[] }> {
  const ajustes = AjustesFoto.parse(pedido.ajustes);
  const previa = await leerInvitacion(slug);
  const dir = dirInvitacion(slug);
  const original = path.join(dir, FOTO_ORIGINAL);
  let origen: string;
  if (pedido.archivo) {
    if (!NOMBRE_PROPUESTA.test(pedido.archivo) || !pedido.archivo.startsWith("foto-")) throw new Error("Esa foto no existe");
    origen = path.join(/* turbopackIgnore: true */ dirPropuestas(dir), pedido.archivo);
    if (!existsSync(origen)) throw new Error("Esa foto ya no está: crea otras.");
  } else {
    if (!previa.foto) throw new Error("La invitación no tiene foto para ajustar.");
    // Invitaciones de antes: la foto actual pasa a ser el original la primera vez.
    if (!existsSync(original)) await fs.copyFile(path.join(dir, previa.foto), original);
    origen = original;
  }
  await aplicarAjustesFoto(origen, path.join(dir, "foto.webp"), ajustes);
  if (pedido.archivo) await fs.copyFile(origen, original);
  const inv = Invitacion.parse({ ...previa, foto: "foto.webp", actualizada: new Date().toISOString() });
  await escribirAtomico(path.join(dir, "invitacion.json"), JSON.stringify(inv, null, 2));
  return { inv, avisos: await construir(inv) };
}

/** La foto sin ajustes de la invitación (para el editor de ajustes). */
export async function rutaFotoOriginal(slug: string): Promise<string | null> {
  const inv = await leerInvitacion(slug);
  if (!inv.foto) return null;
  const dir = dirInvitacion(slug);
  return existsSync(path.join(dir, FOTO_ORIGINAL)) ? path.join(dir, FOTO_ORIGINAL) : path.join(dir, inv.foto);
}

/** Rehace `publicar/` desde el json. Devuelve avisos para la persona (nunca falla por la portada o las letras). */
const rehaciendo = new Map<string, Promise<void>>();

/** Si la invitación se armó con una versión vieja de la página, la vuelve a armar (una sola vez a la vez). */
export async function asegurarVigente(slug: string): Promise<void> {
  const html = await fs.readFile(path.join(dirInvitacion(slug), "publicar", "index.html"), "utf8").catch(() => null);
  if (html?.includes(`<meta name="geeper-pagina" content="${VERSION_PAGINA}">`)) return;
  let tarea = rehaciendo.get(slug);
  if (!tarea) {
    tarea = leerInvitacion(slug).then((inv) => construir(inv)).then(() => undefined).finally(() => rehaciendo.delete(slug));
    rehaciendo.set(slug, tarea);
  }
  await tarea;
}

export async function construir(inv: Invitacion, op: { portada?: boolean; dir?: string } = {}): Promise<string[]> {
  const dir = op.dir ?? dirInvitacion(inv.slug);
  const pub = path.join(dir, "publicar");
  await fs.mkdir(pub, { recursive: true });
  const avisos: string[] = [];
  const { fuentes, fotoB64, fondoB64, fondoBorrosoB64, figurasB64, musicaB64 } = await recursosDe(inv, dir);
  if (fuentes.aviso) avisos.push(fuentes.aviso);
  const { html, ics } = compilar(inv, { fuentesCss: fuentes.css, fotoB64, fondoB64, fondoBorrosoB64, figurasB64, musicaB64 });

  const peso = Buffer.byteLength(html);
  const max = musicaB64 ? PESO_MAX.conAudio : PESO_MAX.sinAudio;
  if (peso > max) avisos.push(`La invitación pesa ${(peso / 1024 ** 2).toFixed(1)} MB (lo ideal es menos de ${max / 1024 ** 2} MB): puede tardar en abrir con datos móviles.`);

  await escribirAtomico(path.join(pub, "index.html"), html);
  await escribirAtomico(path.join(pub, "invitacion.ics"), ics);
  if (inv.urlPublica) await escribirAtomico(path.join(pub, "qr.svg"), renderSVG(inv.urlPublica, { border: 2, ecc: "M" }));
  else await fs.rm(path.join(pub, "qr.svg"), { force: true });
  // qr.png: el QR con dibujo elegido si lleva esta dirección; si no, uno limpio para imprimir.
  if (inv.urlPublica) {
    const arte = path.join(dirInvitacion(inv.slug), "qr-arte.png");
    try {
      if (inv.qrArte?.url === inv.urlPublica && existsSync(arte)) await fs.copyFile(arte, path.join(pub, "qr.png"));
      else await pngQrBase(inv.urlPublica, path.join(pub, "qr.png"), 1024);
    } catch {
      avisos.push("No se pudo hacer la imagen del QR (PNG). El QR de la página sigue funcionando.");
    }
  } else await fs.rm(path.join(pub, "qr.png"), { force: true });

  if (op.portada ?? !process.env.VITEST) {
    try {
      await hacerPortada(inv, fuentes.css, fotoB64, path.join(pub, "portada-og.jpg"));
    } catch {
      avisos.push("No se pudo hacer la imagen de vista previa para WhatsApp (falta el navegador interno). La invitación funciona igual.");
    }
  }
  await armarZip(pub);
  return avisos;
}

/** Zip con lo que se sube a internet. Sin `invitacion.json`: tiene datos que no hacen falta en público. */
export async function armarZip(pub: string): Promise<void> {
  const archivos: Record<string, Uint8Array> = {};
  for (const n of ["index.html", "invitacion.ics", "portada-og.jpg", "qr.png"]) {
    const ruta = path.join(/* turbopackIgnore: true */ pub, n);
    if (existsSync(ruta)) archivos[n] = new Uint8Array(await fs.readFile(ruta));
  }
  await escribirAtomico(path.join(pub, "invitacion.zip"), Buffer.from(zipSync(archivos, { level: 6 })));
}

// ── Portada 800×800 para la vista previa de WhatsApp ────────────────────────────────────────────

/** El Chrome headless que baja Hyperframes (el mismo que usa marca-web.ts); si no, el de Playwright. */
function chrome(): string | undefined {
  for (const base of [path.join(os.homedir(), ".cache", "hyperframes"), CACHE_HF]) {
    try {
      const raiz = path.join(base, "chrome", "chrome-headless-shell");
      const v = readdirSync(raiz).sort().pop()!;
      for (const sub of ["chrome-headless-shell-linux64", "chrome-headless-shell-win64", "chrome-headless-shell-mac-arm64", "chrome-headless-shell-mac-x64"]) {
        for (const exe of ["chrome-headless-shell", "chrome-headless-shell.exe"]) {
          const ruta = path.join(raiz, v, sub, exe);
          if (existsSync(ruta)) return ruta;
        }
      }
    } catch {
      /* no está en esta carpeta */
    }
  }
  return undefined;
}

/**
 * Imagen cuadrada 800×800 del enlace en WhatsApp (cuadrada, WhatsApp la muestra grande, como la del QR):
 * título arriba, nombres, el sobre cerrado con su sello («sobre») o la foto en círculo («portada»), y la
 * fecha y el lugar abajo. Con fondo realista, ocupa toda la imagen.
 */
export function htmlPortada(inv: Invitacion, fuentesCss: string, fotoB64?: string, op: { sobre?: boolean; fondoB64?: string } = {}): string {
  const p = estiloDe(inv);
  const c = p.colores;
  const f = textosFecha(instanteUTC(inv.fecha, inv.hora, inv.zona), inv.zona, inv.formatoHora === "24");
  const { corto } = titulos(inv);
  const foto = op.sobre
    ? `<div class="sobre"><div class="frente"></div><div class="solapa"></div><div class="sello-sobre">${esc(iniciales(inv.nombres))}</div></div>`
    : fotoB64
      ? `<div class="foto" style="background-image:url(data:image/webp;base64,${fotoB64})"></div>`
      : `<div class="foto sello"><span>${esc(iniciales(inv.nombres))}</span></div>`;
  const fondo = op.fondoB64
    ? `radial-gradient(ellipse at center,rgba(0,0,0,.3),rgba(0,0,0,.6)),url(data:image/webp;base64,${op.fondoB64}) center/cover`
    : `radial-gradient(120% 120% at 50% 20%,${c.fondo2},${c.fondo})`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>${fuentesCss}
*{margin:0;box-sizing:border-box}body{width:800px;height:800px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:22px;padding:44px 50px;text-align:center;background:${fondo};color:${c.claro};font-family:'${p.letras.texto}',Georgia,serif;text-shadow:${op.fondoB64 ? "0 2px 12px rgba(0,0,0,.65)" : "none"}}
.sobre{position:relative;flex:0 0 auto;width:400px;height:266px;border-radius:12px;background:color-mix(in srgb,${c.sobre} 80%,#000);box-shadow:0 26px 54px rgba(0,0,0,.5);overflow:hidden}
.sobre .frente{position:absolute;inset:0;background:${c.sobre};clip-path:polygon(0 0,50% 55%,100% 0,100% 100%,0 100%)}
.sobre .solapa{position:absolute;left:0;right:0;top:0;height:62%;background:color-mix(in srgb,${c.sobre} 88%,#fff);clip-path:polygon(0 0,100% 0,50% 100%)}
.sello-sobre{position:absolute;left:50%;top:62%;width:104px;height:104px;margin:-52px 0 0 -52px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-family:'${p.letras.titulos}',cursive;font-size:44px;text-shadow:none;color:color-mix(in srgb,${c.sello} 35%,#000);background:radial-gradient(circle at 35% 30%,color-mix(in srgb,${c.sello} 55%,#fff),${c.sello} 55%,color-mix(in srgb,${c.sello} 70%,#000));box-shadow:0 6px 14px rgba(0,0,0,.4),inset 0 0 0 7px color-mix(in srgb,${c.sello} 85%,#000)}
.foto{flex:0 0 auto;width:280px;height:280px;border-radius:50%;background:center/cover;border:9px solid ${c.tarjeta};box-shadow:0 20px 50px rgba(0,0,0,.35)}
.sello{display:flex;align-items:center;justify-content:center;background:${c.sello};font-family:'${p.letras.titulos}',cursive;font-size:110px;color:${c.tarjeta}}
.pre{letter-spacing:.3em;text-transform:uppercase;font-size:28px;opacity:.95}h1{font-family:'${p.letras.titulos}',cursive;font-weight:400;font-size:84px;line-height:1.02;max-width:100%}
.fecha{font-size:32px;line-height:1.3}.fecha+.fecha{font-size:26px;opacity:.9}</style></head>
<body><p class="pre">${esc(corto)}</p><h1>${esc(inv.nombres)}</h1>${foto}<div><p class="fecha">${esc(f.fecha)}</p><p class="fecha">${esc(inv.lugar.nombre)}</p></div></body></html>`;
}

async function fondoB64(inv: Invitacion): Promise<string | undefined> {
  if (!inv.fondo) return undefined;
  return fs.readFile(path.join(dirInvitacion(inv.slug), inv.fondo)).then((b) => b.toString("base64"), () => undefined);
}

async function hacerPortada(inv: Invitacion, fuentesCss: string, fotoB64: string | undefined, destino: string): Promise<void> {
  const pw = await import("playwright-core");
  const nav = await pw.chromium.launch({ executablePath: chrome() });
  try {
    const qr = vistaPreviaQr(inv) ? path.join(dirInvitacion(inv.slug), "qr-arte.png") : null;
    const conQr = qr && existsSync(qr) ? (await fs.readFile(qr)).toString("base64") : null;
    const page = await nav.newPage({ viewport: { width: 800, height: 800 } });
    const html = conQr
      ? `<!doctype html><style>html,body{margin:0}img{display:block;width:800px;height:800px}</style><img src="data:image/png;base64,${conQr}">`
      : htmlPortada(inv, fuentesCss, fotoB64, { sobre: (inv.vistaPrevia ?? "sobre") === "sobre", fondoB64: await fondoB64(inv) });
    await page.setContent(html, { waitUntil: "load", timeout: 30_000 });
    await page.evaluate(() => document.fonts.ready);
    // Nombres largos: se achican hasta que todo quepa en el cuadrado.
    await page.evaluate(`(() => { const h = document.querySelector('h1'); if (!h) return; let t = 84; while (document.body.scrollHeight > 800 && t > 40) { t -= 4; h.style.fontSize = t + 'px'; } })()`);
    const jpg = await page.screenshot({ type: "jpeg", quality: 86 });
    await escribirAtomico(destino, jpg);
  } finally {
    await nav.close().catch(() => {});
  }
}
