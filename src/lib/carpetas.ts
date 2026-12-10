/**
 * «Nuevo video → Desde una carpeta»: qué carpetas de esta PC se pueden recorrer y elegir, y la copia
 * filtrada con la que se trabaja. La carpeta original sólo se lee.
 */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { datosPorDefecto } from "./plataforma";
import { dirDatos } from "./rutas";

/** Dónde se puede mirar: la carpeta personal y los discos de Windows (/mnt/c, /mnt/d…). */
export interface Lugares {
  personal: string;
  discos: string[];
  /** Carpetas de datos de Geeper: ni se recorren ni se copian. */
  datos: string[];
}

export async function lugares(): Promise<Lugares> {
  const personal = await real(os.homedir());
  const montajes = await fs.readdir("/mnt").catch(() => [] as string[]);
  const discos = montajes.filter((n) => /^[a-z]$/.test(n)).sort().map((n) => `/mnt/${n}`);
  // También las carpetas de datos de las otras formas de abrir Geeper (desarrollo y app).
  const datos = await Promise.all([dirDatos(), datosPorDefecto(), path.join(personal, "geeper-data"), path.join(personal, "Geeper")].map(real));
  return { personal, discos, datos };
}

const real = (r: string) => fs.realpath(r).catch(() => path.resolve(r));

const dentro = (hijo: string, padre: string) => hijo === padre || hijo.startsWith(padre + path.sep);

/** Lo que la persona escribe o pega, también como lo da Windows, a una ruta de aquí. */
export function normalizarRuta(texto: string, personal = os.homedir()): string {
  let r = texto.trim().replace(/^["']+|["']+$/g, "");
  const wsl = /^\\\\wsl(?:\.localhost|\$)\\[^\\]+(\\.*)?$/i.exec(r);
  if (wsl) r = (wsl[1] ?? "\\").replace(/\\/g, "/");
  const win = /^([A-Za-z]):(?:[\\/](.*))?$/.exec(r);
  if (win) r = `/mnt/${win[1]!.toLowerCase()}/${(win[2] ?? "").replace(/\\/g, "/")}`;
  if (r === "~" || r.startsWith("~/")) r = path.join(personal, r.slice(1));
  if (!path.isAbsolute(r) || r.includes("\0")) throw new Error("Escribe la dirección completa de la carpeta.");
  return path.resolve(r);
}

/** Por qué no se puede ni mirar dentro de una ruta ya resuelta; null si se puede. */
function motivoSinAcceso(ruta: string, l: Lugares): string | null {
  const base = [l.personal, ...l.discos].find((b) => dentro(ruta, b));
  if (!base) return "Sólo puedes elegir carpetas tuyas o de los discos de Windows.";
  const partes = path.relative(base, ruta).split(path.sep).filter(Boolean);
  if (partes.some((p) => p.startsWith(".") || p.startsWith("$") || p.toLowerCase() === "appdata")) return "Esa carpeta está oculta o guarda datos de programas.";
  if (l.datos.some((d) => dentro(ruta, d))) return "Esa es la carpeta donde Geeper guarda tus videos.";
  return null;
}

/** Por qué una carpeta que sí se puede mirar no se puede usar entera; null si se puede. */
function motivoNoElegible(ruta: string, l: Lugares): string | null {
  const amplia = "Esa carpeta tiene demasiadas cosas tuyas. Entra y elige una más concreta.";
  if (ruta === l.personal) return amplia;
  const disco = l.discos.find((d) => dentro(ruta, d));
  if (disco && !dentro(ruta, l.personal)) {
    const partes = path.relative(disco, ruta).split(path.sep).filter(Boolean);
    if (partes.length === 0) return amplia;
    if (partes[0]!.toLowerCase() === "users" && partes.length <= 2) return amplia;
  }
  return null;
}

async function resolver(texto: string, l: Lugares): Promise<string> {
  const pedida = normalizarRuta(texto, l.personal);
  const ruta = await fs.realpath(pedida).catch(() => null);
  if (!ruta || !(await fs.stat(ruta)).isDirectory()) throw new Error("No encontré esa carpeta.");
  const motivo = motivoSinAcceso(ruta, l);
  if (motivo) throw new Error(motivo);
  return ruta;
}

/** La ruta real de una carpeta que se puede usar para un video; si no, explica por qué. */
export async function carpetaElegible(texto: string, l?: Lugares): Promise<string> {
  const donde = l ?? (await lugares());
  const ruta = await resolver(texto, donde);
  const motivo = motivoNoElegible(ruta, donde);
  if (motivo) throw new Error(motivo);
  return ruta;
}

export interface Listado {
  ruta: string;
  nombre: string;
  padre: string | null;
  motivo: string | null;
  carpetas: { nombre: string; ruta: string }[];
  accesos: { nombre: string; ruta: string }[];
}

/** Las subcarpetas de una carpeta (sin texto: la personal). */
export async function listar(texto?: string, l?: Lugares): Promise<Listado> {
  const donde = l ?? (await lugares());
  const ruta = await resolver(texto?.trim() ? texto : donde.personal, donde);
  const entradas = await fs.readdir(ruta, { withFileTypes: true }).catch(() => {
    throw new Error("No puedo abrir esa carpeta.");
  });
  const carpetas = entradas
    .filter((e) => e.isDirectory() && !motivoSinAcceso(path.join(ruta, e.name), donde))
    .map((e) => ({ nombre: e.name, ruta: path.join(ruta, e.name) }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))
    .slice(0, 500);
  const arriba = path.dirname(ruta);
  return {
    ruta,
    nombre: path.basename(ruta) || ruta,
    padre: arriba !== ruta && !motivoSinAcceso(arriba, donde) ? arriba : null,
    motivo: motivoNoElegible(ruta, donde),
    carpetas,
    accesos: [{ nombre: "Tu carpeta", ruta: donde.personal }, ...donde.discos.map((d) => ({ nombre: `Disco ${d.slice(-1).toUpperCase()}`, ruta: d }))],
  };
}

// ---------- la copia de trabajo ----------

/** Carpetas que nunca se copian (además de las ocultas): dependencias, armado y base de datos. */
const CARPETAS_FUERA = new Set(["node_modules", "dist", "build", "out", "target", "coverage", "vendor", "venv", "__pycache__", "supabase", "secrets", "claves", "respaldos", "backups"]);

/**
 * Sólo se copia lo que sirve para hacer un video: código, textos, imágenes, audio, video y letras. Todo
 * lo demás queda fuera (claves, certificados, bases de datos, volcados, hojas de cálculo, comprimidos…).
 */
const EXTENSIONES = new Set([
  "js", "jsx", "mjs", "cjs", "ts", "tsx", "vue", "svelte", "astro", "html", "htm", "css", "scss", "sass", "less",
  "md", "mdx", "txt", "json", "yml", "yaml", "toml", "py", "rb", "go", "rs", "php", "java", "kt", "swift", "dart", "cs",
  "svg", "png", "jpg", "jpeg", "webp", "gif", "avif", "heic", "mp4", "mov", "webm", "mkv", "m4v", "mp3", "wav", "m4a", "ogg", "flac",
  "ttf", "otf", "woff", "woff2", "lottie",
]);

const NOMBRE_SECRETO = /secret|credential|password|contrase|service[-_.]?account|client_secret|^id_(rsa|ed25519|ecdsa)|^redes\.json$|^web-clave/i;
const CONTENIDO_SECRETO = /-----BEGIN [A-Z ]*PRIVATE KEY-----|\bsk-ant-[\w-]{20,}|\bsk_live_\w{16,}|\bgh[pousr]_\w{30,}|\bgithub_pat_\w{30,}|\bAKIA[0-9A-Z]{16}\b|\beyJ[\w-]{15,}\.eyJ[\w-]{15,}\.[\w-]{20,}/;
const TEXTO_REVISABLE = 2 * 1024 * 1024;

export interface Topes {
  archivos: number;
  bytes: number;
  porArchivo: number;
}
export const TOPES: Topes = { archivos: 3000, bytes: 600 * 1024 * 1024, porArchivo: 250 * 1024 * 1024 };

export function seCopia(nombre: string): boolean {
  if (nombre.startsWith(".") || NOMBRE_SECRETO.test(nombre)) return false;
  return EXTENSIONES.has(path.extname(nombre).slice(1).toLowerCase());
}

/** Copia filtrada de `origen` (ya validada con carpetaElegible) en `destino`, que no debe existir. */
export async function copiarCarpeta(origen: string, destino: string, o: { datos: string[]; topes?: Topes; signal?: AbortSignal }): Promise<{ archivos: number; bytes: number; omitidos: number }> {
  const topes = o.topes ?? TOPES;
  const total = { archivos: 0, bytes: 0, omitidos: 0 };
  let vistos = 0;
  const grande = () => new Error("La carpeta es muy grande para un video. Elige una más chica.");
  const recorrer = async (rel: string, nivel: number): Promise<void> => {
    const entradas = await fs.readdir(path.join(origen, rel), { withFileTypes: true });
    for (const e of entradas) {
      o.signal?.throwIfAborted();
      if (++vistos > 50_000) throw grande();
      const relativa = path.join(rel, e.name);
      const desde = path.join(origen, relativa);
      if (e.isDirectory()) {
        const fuera = nivel >= 12 || e.name.startsWith(".") || CARPETAS_FUERA.has(e.name.toLowerCase()) || o.datos.some((d) => dentro(desde, d));
        if (fuera) total.omitidos++;
        else await recorrer(relativa, nivel + 1);
        continue;
      }
      // Los enlaces no son archivos ni carpetas aquí: nunca se siguen.
      if (!e.isFile() || !seCopia(e.name)) {
        total.omitidos++;
        continue;
      }
      const { size } = await fs.lstat(desde);
      if (size > topes.porArchivo || (size <= TEXTO_REVISABLE && CONTENIDO_SECRETO.test(await fs.readFile(desde, "latin1")))) {
        total.omitidos++;
        continue;
      }
      if (++total.archivos > topes.archivos || (total.bytes += size) > topes.bytes) throw grande();
      const hacia = path.join(destino, relativa);
      await fs.mkdir(path.dirname(hacia), { recursive: true });
      await fs.copyFile(desde, hacia, fs.constants.COPYFILE_EXCL);
    }
  };
  await fs.mkdir(path.dirname(destino), { recursive: true });
  await fs.mkdir(destino);
  try {
    await recorrer("", 0);
    if (!total.archivos) throw new Error("En esa carpeta no hay nada con qué hacer un video.");
  } catch (e) {
    await fs.rm(destino, { recursive: true, force: true });
    throw e;
  }
  return total;
}
