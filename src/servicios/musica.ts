/**
 * La app «Música» en el servidor: las canciones que vienen con Geeper, las creadas con IA y las de las carpetas
 * que elige la persona. Las carpetas sólo se leen. Lo propio (listas, favoritas, portadas sacadas de los
 * archivos) queda en `<datos>/_musica/`. Nada sale de la computadora y ninguna ruta llega a la pantalla.
 */
import { createHash, randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { guardarProyecto, registrarAssetsEnDb } from "@/lib/almacen";
import { escribirAtomico } from "@/lib/archivos";
import { ANIMOS } from "@/lib/animos-musica";
import { musicaLibre, ponerArchivoDeMusica, ponerMusicaLibre, rutaSonidoLibre, sonidoLibre } from "@/lib/audio-libre";
import { carpetaElegible } from "@/lib/carpetas";
import { db } from "@/lib/db";
import { cabecerasValidador, rangoVigente, sinCambios } from "@/lib/etag";
import { aplicarCambio, datosDelNombre, ES_ID_CANCION, EsquemaEstado, ESTADO_VACIO, leerLetra, type Cambio, type Cancion, type DatosMusica, type EstadoMusica, type Letra } from "@/lib/musica";
import { correr } from "@/lib/proceso";
import { versionDeProyecto } from "@/lib/render";
import { dirDatos, dirProyecto, FFMPEG, FFPROBE } from "@/lib/rutas";
import { ID_MUSICA } from "./artcraft-motor/catalogo";
import { leerMedio, listarMedios, rutaArchivo } from "./artcraft-motor/medios";
import { LICENCIA_MUSICA_IA } from "./musica-ia";

const MIMES: Record<string, string> = { ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".aac": "audio/aac", ".flac": "audio/flac", ".wav": "audio/wav", ".ogg": "audio/ogg", ".oga": "audio/ogg", ".opus": "audio/ogg" };
const MAX_CANCIONES = 10_000;
const MAX_NIVEL = 10;

const dir = () => path.join(dirDatos(), "_musica");
const huella = (t: string) => createHash("sha256").update(t).digest("hex").slice(0, 20);

// ---- Listas, favoritas y carpetas ----
const rutaEstado = () => path.join(dir(), "estado.json");
async function leerEstado(): Promise<EstadoMusica> {
  const texto = await fs.readFile(rutaEstado(), "utf8").catch((e: NodeJS.ErrnoException) => {
    if (e.code === "ENOENT") return null;
    throw e;
  });
  // Un archivo dañado no se pisa en silencio: se avisa y las listas quedan como estaban.
  if (texto === null) return ESTADO_VACIO;
  try {
    return EsquemaEstado.parse(JSON.parse(texto));
  } catch {
    throw new Error("No pude leer tus listas de música: el archivo donde se guardan está dañado.");
  }
}

let turno: Promise<unknown> = Promise.resolve();
/** Los cambios van de a uno: dos toques seguidos no se pisan. */
function enTurno<T>(f: () => Promise<T>): Promise<T> {
  const r = turno.then(f, f);
  turno = r.catch(() => undefined);
  return r;
}

export function cambiar(c: Cambio): Promise<{ lista?: string }> {
  return enTurno(async () => {
    const e = await leerEstado();
    const nueva = randomBytes(6).toString("hex");
    let r: EstadoMusica;
    if (c.tipo === "agregarCarpeta") {
      const ruta = await carpetaElegible(c.ruta);
      r = { ...e, carpetas: [...new Set([...e.carpetas, ruta])] };
      buscadas = null;
    } else if (c.tipo === "quitarCarpeta") {
      r = { ...e, carpetas: e.carpetas.filter((x) => huella(x) !== c.carpeta) };
      buscadas = null;
    } else r = aplicarCambio(e, c, nueva);
    await fs.mkdir(dir(), { recursive: true });
    await escribirAtomico(rutaEstado(), JSON.stringify(r, null, 2));
    return c.tipo === "crearLista" ? { lista: nueva } : {};
  });
}

// ---- Las canciones de la computadora ----
interface Archivo { id: string; ruta: string; clave: string }
interface Ficha { titulo: string; artista: string; album: string; segundos: number; imagen: boolean; letra: string | null }

interface Busqueda { clave: string; cuando: number; archivos: Map<string, Archivo>; faltan: Set<string> }
let buscadas = null as Busqueda | null;
let buscando = null as Promise<Busqueda> | null;

/** Los archivos de música de las carpetas. Los enlaces y lo oculto no se siguen. */
async function archivosDe(carpetas: string[], fresco = false): Promise<Busqueda> {
  const clave = JSON.stringify([dirDatos(), carpetas]);
  if (!fresco && buscadas?.clave === clave && Date.now() - buscadas.cuando < 60_000) return buscadas;
  if (buscando) {
    const r = await buscando;
    if (r.clave === clave) return r;
  }
  buscando = (async () => {
    const archivos = new Map<string, Archivo>();
    const faltan = new Set<string>();
    const mirar = async (carpeta: string, nivel: number): Promise<void> => {
      const entradas = await fs.readdir(carpeta, { withFileTypes: true });
      for (const e of entradas.sort((a, b) => a.name.localeCompare(b.name, "es", { numeric: true }))) {
        if (archivos.size >= MAX_CANCIONES) return;
        if (e.name.startsWith(".")) continue;
        const ruta = path.join(carpeta, e.name);
        if (e.isDirectory()) {
          if (nivel < MAX_NIVEL) await mirar(ruta, nivel + 1).catch(() => undefined);
        } else if (e.isFile() && path.extname(e.name).toLowerCase() in MIMES) {
          const st = await fs.stat(ruta).catch(() => null);
          if (st) archivos.set(huella(ruta), { id: huella(ruta), ruta, clave: `${st.size}-${Math.round(st.mtimeMs)}` });
        }
      }
    };
    for (const c of carpetas) await mirar(c, 0).catch(() => faltan.add(c));
    return (buscadas = { clave, cuando: Date.now(), archivos, faltan });
  })().finally(() => { buscando = null; });
  return buscando;
}

const rutaFichas = () => path.join(dir(), "fichas.json");
let fichas: { dir: string; mapa: Map<string, { clave: string; ficha: Ficha }> } | null = null;
async function cargarFichas() {
  if (fichas?.dir === dir()) return fichas.mapa;
  const guardadas = await fs.readFile(rutaFichas(), "utf8").then((t) => JSON.parse(t) as [string, { clave: string; ficha: Ficha }][]).catch(() => []);
  fichas = { dir: dir(), mapa: new Map(guardadas) };
  return fichas.mapa;
}

/** Lo que dice ffprobe de un archivo: título, quién, disco, duración, si trae portada y letra. */
export function fichaDe(salida: string, archivo: string): Ficha {
  const j = JSON.parse(salida || "{}") as { format?: { duration?: string; tags?: Record<string, string> }; streams?: { codec_type?: string; duration?: string; tags?: Record<string, string> }[] };
  // En los .ogg los datos vienen en la pista, no en el archivo.
  const juntos = { ...(j.streams?.find((s) => s.codec_type === "audio")?.tags ?? {}), ...(j.format?.tags ?? {}) };
  const tags = new Map(Object.entries(juntos).map(([k, v]) => [k.toLowerCase(), String(v).trim()]));
  const letra = [...tags].find(([k, v]) => v && /^(unsynced)?lyrics(-|$)/.test(k))?.[1] ?? null;
  const nombre = datosDelNombre(path.basename(archivo));
  const s = Number(j.format?.duration ?? j.streams?.[0]?.duration);
  return {
    titulo: tags.get("title") || nombre.titulo,
    artista: tags.get("artist") || tags.get("album_artist") || nombre.artista,
    album: tags.get("album") || "",
    segundos: Number.isFinite(s) && s > 0 ? Math.round(s * 10) / 10 : 0,
    imagen: !!j.streams?.some((x) => x.codec_type === "video"),
    letra: letra && letra.length < 100_000 ? letra : null,
  };
}

let leyendo: Promise<void> | null = null;
/** Lee en segundo plano lo que falta, de a cuatro: la lista sale enseguida con el nombre de cada archivo. */
function leerFichas(pendientes: Archivo[]): void {
  if (leyendo || !pendientes.length) return;
  leyendo = (async () => {
    const mapa = await cargarFichas();
    const fila = [...pendientes];
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let a = fila.shift(); a; a = fila.shift()) {
        const r = await correr(FFPROBE, ["-v", "error", "-show_entries", "format=duration:format_tags:stream=codec_type,duration:stream_tags", "-of", "json", a.ruta], { permitirFallo: true, timeout: 20_000, signal: null }).catch(() => null);
        let ficha: Ficha;
        try { ficha = fichaDe(r?.stdout ?? "", a.ruta); } catch { ficha = fichaDe("", a.ruta); }
        mapa.set(a.id, { clave: a.clave, ficha });
      }
    }));
    await fs.mkdir(dir(), { recursive: true });
    await escribirAtomico(rutaFichas(), JSON.stringify([...mapa]));
  })().catch(() => undefined).finally(() => { leyendo = null; });
}

const PORTADAS = ["cover.jpg", "cover.png", "folder.jpg", "folder.png", "front.jpg", "front.png"];
async function portadaDeCarpeta(archivo: string): Promise<string | null> {
  const nombres = await fs.readdir(path.dirname(archivo)).catch(() => [] as string[]);
  const n = nombres.find((x) => PORTADAS.includes(x.toLowerCase()));
  return n ? path.join(path.dirname(archivo), n) : null;
}

export async function datosDeMusica(): Promise<DatosMusica> {
  const e = await leerEstado();
  const libres = musicaLibre(null).map((s): Cancion => ({ id: `libre:${s.id}`, origen: "libre", titulo: s.nombre, artista: "", album: ANIMOS[s.grupo] ?? "", animo: s.grupo, segundos: s.segundos, portada: false, letra: false }));
  const ia = (await listarMedios()).filter((m) => m.clase === "audio" && m.modelo === ID_MUSICA && !m.interno && !m.quitado)
    .map((m): Cancion => ({ id: `ia:${m.token}`, origen: "ia", titulo: m.nombre || m.prompt?.slice(0, 60) || "Canción", artista: "", album: "", animo: null, segundos: (m.milisegundos ?? 0) / 1000, portada: false, letra: false }));
  const { archivos, faltan } = await archivosDe(e.carpetas);
  const mapa = await cargarFichas();
  const pendientes: Archivo[] = [];
  const conPortada = new Map<string, boolean>();
  const pc: Cancion[] = [];
  for (const a of archivos.values()) {
    const g = mapa.get(a.id);
    if (g?.clave !== a.clave) pendientes.push(a);
    const f = g?.ficha ?? { ...datosDelNombre(path.basename(a.ruta)), album: "", segundos: 0, imagen: false, letra: null };
    const carpeta = path.dirname(a.ruta);
    if (!conPortada.has(carpeta)) conPortada.set(carpeta, (await portadaDeCarpeta(a.ruta)) !== null);
    // Que haya un .lrc al lado se mira al abrir la letra: preguntar por cada canción haría lenta la lista.
    pc.push({ id: `pc:${a.id}`, origen: "pc", titulo: f.titulo, artista: f.artista, album: f.album || path.basename(carpeta), animo: null, segundos: f.segundos, portada: f.imagen || conPortada.get(carpeta)!, letra: f.letra !== null });
  }
  leerFichas(pendientes);
  return {
    canciones: [...pc, ...ia, ...libres], favoritas: e.favoritas, listas: e.listas, recientes: e.recientes, leyendo: pendientes.length,
    carpetas: e.carpetas.map((c) => ({ id: huella(c), nombre: path.basename(c), falta: faltan.has(c) })),
  };
}

async function archivoPc(id: string): Promise<Archivo | null> {
  const e = await leerEstado();
  const buscar = async (fresco: boolean) => (await archivosDe(e.carpetas, fresco)).archivos.get(id.slice(3)) ?? null;
  return (await buscar(false)) ?? buscar(true);
}

/** El archivo de una canción. Sale de la lista de Geeper, nunca de lo que escribe quien pide. */
async function rutaDe(id: string): Promise<{ ruta: string; mime: string } | null> {
  if (!ES_ID_CANCION.test(id)) return null;
  if (id.startsWith("libre:")) {
    const s = sonidoLibre(id.slice(6));
    return s?.tipo === "musica" ? { ruta: rutaSonidoLibre(s), mime: "audio/ogg" } : null;
  }
  if (id.startsWith("ia:")) {
    const m = await leerMedio(id.slice(3));
    return m?.clase === "audio" ? { ruta: rutaArchivo(m), mime: m.tipo === "mp3" ? "audio/mpeg" : "audio/wav" } : null;
  }
  const a = await archivoPc(id);
  return a && { ruta: a.ruta, mime: MIMES[path.extname(a.ruta).toLowerCase()]! };
}

const noExiste = () => new Response("No existe", { status: 404 });

/** El audio, por partes si el navegador lo pide así (para adelantar). */
export async function servirCancion(req: Request, id: string): Promise<Response> {
  const a = await rutaDe(id);
  const st = a && (await fs.stat(a.ruta).catch(() => null));
  if (!a || !st?.isFile()) return noExiste();
  const validador = cabecerasValidador(st);
  const cab: Record<string, string> = { "content-type": a.mime, "accept-ranges": "bytes", "cache-control": "no-cache", "x-content-type-options": "nosniff", ...validador };
  if (sinCambios(req, st)) return new Response(null, { status: 304, headers: { ...validador, "cache-control": "no-cache" } });
  const m = rangoVigente(req, st) ? /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "") : null;
  if (m && (m[1] || m[2])) {
    const ini = Math.max(0, m[1] ? Number(m[1]) : st.size - Number(m[2]));
    const fin = Math.min(st.size - 1, m[1] && m[2] ? Number(m[2]) : st.size - 1);
    if (ini > fin) return new Response(null, { status: 416, headers: { "content-range": `bytes */${st.size}` } });
    return new Response(Readable.toWeb(createReadStream(a.ruta, { start: ini, end: fin })) as ReadableStream, { status: 206, headers: { ...cab, "content-range": `bytes ${ini}-${fin}/${st.size}`, "content-length": String(fin - ini + 1) } });
  }
  return new Response(Readable.toWeb(createReadStream(a.ruta)) as ReadableStream, { headers: { ...cab, "content-length": String(st.size) } });
}

const sacando = new Map<string, Promise<Buffer | null>>();
/** La portada de una canción de la computadora: la que trae adentro o la imagen de su carpeta, en chico. */
export async function servirPortada(id: string): Promise<Response> {
  const a = id.startsWith("pc:") && ES_ID_CANCION.test(id) ? await archivoPc(id) : null;
  if (!a) return noExiste();
  const destino = path.join(dir(), "portadas", `${huella(a.id + a.clave)}.jpg`);
  let p = sacando.get(destino);
  if (!p) {
    p = (async () => {
      const lista = await fs.readFile(destino).catch(() => null);
      if (lista) return lista;
      await fs.mkdir(path.dirname(destino), { recursive: true });
      for (const de of [a.ruta, await portadaDeCarpeta(a.ruta)]) {
        if (!de) continue;
        const tmp = `${destino}.${randomBytes(4).toString("hex")}.jpg`;
        const r = await correr(FFMPEG, ["-v", "error", "-y", "-i", de, "-map", "0:v:0", "-frames:v", "1", "-vf", "scale=480:480:force_original_aspect_ratio=increase,crop=480:480", "-q:v", "4", tmp], { permitirFallo: true, timeout: 20_000, signal: null }).catch(() => null);
        if (r?.codigo === 0) {
          await fs.rename(tmp, destino);
          return fs.readFile(destino);
        }
        await fs.rm(tmp, { force: true });
      }
      return null;
    })().finally(() => sacando.delete(destino));
    sacando.set(destino, p);
  }
  const b = await p;
  return b ? new Response(new Uint8Array(b), { headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=86400" } }) : noExiste();
}

/** La letra: el archivo .lrc o .txt con el mismo nombre que la canción o, si no, la que trae adentro. */
export async function letraDe(id: string): Promise<Letra | null> {
  const a = id.startsWith("pc:") && ES_ID_CANCION.test(id) ? await archivoPc(id) : null;
  if (!a) return null;
  const base = a.ruta.slice(0, -path.extname(a.ruta).length);
  for (const ext of [".lrc", ".txt"]) {
    const st = await fs.lstat(base + ext).catch(() => null);
    if (st?.isFile() && st.size < 500_000) return leerLetra(await fs.readFile(base + ext, "utf8"));
  }
  const letra = (await cargarFichas()).get(a.id)?.ficha.letra;
  return letra ? leerLetra(letra) : null;
}

/** La pone como música de un video. Sólo las que se pueden usar: las de Geeper y las creadas con IA. */
export async function usarEnVideo(cancion: string, proyectoId: string): Promise<{ version: number; nombre: string }> {
  const fila = await db.proyecto.findUniqueOrThrow({ where: { id: proyectoId } });
  if (fila.versionActual < 1) throw new Error("El video todavía no está armado.");
  const { p } = await versionDeProyecto(proyectoId);
  const carpeta = dirProyecto(fila.slug);
  let nombre: string;
  let nuevo;
  if (cancion.startsWith("libre:")) {
    const s = sonidoLibre(cancion.slice(6));
    if (s?.tipo !== "musica") throw new Error("Esa canción no está entre las que vienen con Geeper.");
    nombre = s.nombre;
    nuevo = await ponerMusicaLibre(carpeta, p, s);
  } else if (cancion.startsWith("ia:")) {
    const m = await leerMedio(cancion.slice(3));
    if (m?.clase !== "audio" || m.modelo !== ID_MUSICA) throw new Error("Esa canción ya no existe.");
    nombre = m.nombre || "Canción";
    nuevo = await ponerArchivoDeMusica(carpeta, p, {
      origen: rutaArchivo(m), ruta: `assets/musica-ia-${m.token}.${m.tipo}`, licencia: LICENCIA_MUSICA_IA,
      regenerar: { musicaIa: true, titulo: nombre, medio: m.token }, segundos: (m.milisegundos ?? 60_000) / 1000,
    });
  } else throw new Error("Las canciones de tu computadora son sólo para escuchar: para usarlas en un video hace falta permiso de su autor.");
  const version = await guardarProyecto(proyectoId, nuevo, `Música: «${nombre}»`);
  await registrarAssetsEnDb(proyectoId, nuevo);
  return { version, nombre };
}
