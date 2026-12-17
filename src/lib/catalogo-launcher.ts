/**
 * El catálogo del ArtCraft Launcher (github.com/storytold/craft-launcher): la lista de la Craft App Suite,
 * con la última versión estable de cada app y la suma SHA-256 de cada archivo. Lo publica getartcraft.com
 * firmado con Ed25519; la clave pública va fija aquí (la misma que el Launcher compila en
 * crates/core/assets/launcher-catalog-public-key.pem). Un catálogo cuya firma no coincide se descarta.
 *
 * Media lo usa para saber qué versión es la última y cuándo salió. Instalar sigue comprobando el archivo
 * contra el SHA256SUMS.txt de la release en GitHub. Se pide como mucho una vez por hora y queda en disco
 * (`<datos>/launcher-catalog.toml`): sin internet, sirve la última copia buena.
 */
import { createPublicKey, verify } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { escribirAtomico } from "./archivos";
import { dirDatos } from "./rutas";

export const CATALOGO_URL = "https://getartcraft.com/launcher-catalog.toml";
export const FIRMA_URL = "https://getartcraft.com/launcher-catalog.toml.sig";
const CLAVE = "-----BEGIN PUBLIC KEY-----\nMCowBQYDK2VwAyEArvYP9xTYyIXT+nJ3kRzhHtkTqbC1UnDCHPvO8iP/qRs=\n-----END PUBLIC KEY-----\n";
/** El Launcher no acepta catálogos más grandes ni firmas más largas. */
const MAX_CATALOGO = 8 * 1024 * 1024;
const MAX_FIRMA = 128;
const VIGENCIA_MS = 60 * 60_000;

export interface AppLauncher {
  id: string;
  nombre: string;
  /** Quién la hace: «ArtCraft» o el equipo de una app de la comunidad. */
  editor: string;
  /** owner/repo en GitHub. */
  repo: string;
  /** La frase corta del catálogo, en inglés («Image editing»). */
  lema: string;
  comunidad: boolean;
  /** Color de la app [r, g, b]. */
  color: [number, number, number] | null;
  version: string | null;
  /** Cuándo salió la versión estable (ISO). */
  fecha: string | null;
  /** Página de la release. */
  url: string | null;
  /** El archivo web de la versión estable, si tiene. */
  web: { archivo: string; sha256: string } | null;
  /** El ícono oficial de la app (PNG en getartcraft.com) y su SHA-256. */
  icono: { url: string; sha256: string } | null;
  /** Su página (getartcraft.com/apps/… o la del equipo que la hace). */
  sitio: string | null;
  /** La ficha de la app, como la muestra el Launcher (en inglés; la traduce catalogo-launcher-es). */
  ficha: FichaLauncher;
}

export interface FichaLauncher {
  titular: string;
  acerca: string;
  plataformas: string;
  funciones: { titulo: string; texto: string }[];
  /** Capturas de pantalla; `clave` es su nombre en el catálogo («hero», «curve»…). */
  capturas: { clave: string; url: string; leyenda: string }[];
}

/** Sólo las capturas que el Launcher sirve desde getartcraft.com. */
export const URL_CAPTURA = /^https:\/\/getartcraft\.com\/launcher-screenshots\/v\d+\/[a-z0-9-]+\/[a-z0-9_-]+\.(jpe?g|png|webp)$/;

/** ¿La firma es del catálogo y de la clave fija? (función pura; `clave` sólo cambia en las pruebas). */
export function firmaValida(bytes: Buffer, firmaBase64: string, clave: string = CLAVE): boolean {
  const firma = Buffer.from(firmaBase64.trim(), "base64");
  if (firma.length !== 64 || bytes.length > MAX_CATALOGO) return false;
  try {
    return verify(null, bytes, createPublicKey(clave), firma);
  } catch {
    return false;
  }
}

/** Un valor TOML de una línea: texto, número, booleano o lista de números. null si es otra cosa. */
function valor(crudo: string): unknown {
  const v = crudo.trim();
  if (v.startsWith('"') && !v.startsWith('"""')) {
    // Los escapes de TOML de una línea son los de JSON (salvo \U y \e, que el catálogo no usa).
    try {
      return JSON.parse(v.replace(/\s+#.*$/, ""));
    } catch {
      return null;
    }
  }
  if (v === "true" || v === "false") return v === "true";
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  if (/^\[[\d\s,]*\]$/.test(v)) return v.slice(1, -1).split(",").map((x) => x.trim()).filter(Boolean).map(Number);
  return null;
}

type ArchivoLauncher = { name?: string; sha256?: string };
type FuncionLauncher = FichaLauncher["funciones"][number];
type CapturaLauncher = FichaLauncher["capturas"][number];

function guardarWeb(actual: AppLauncher | null, archivo: ArchivoLauncher | null) {
  if (actual && archivo?.name && archivo.sha256 && /^[a-f0-9]{64}$/.test(archivo.sha256) && /-web-[\d.]+\.(zip|tar\.gz)$/.test(archivo.name)) {
    actual.web ??= { archivo: archivo.name, sha256: archivo.sha256 };
  }
}

function leerCampoApp(actual: AppLauncher, clave: string, v: unknown) {
  if (clave === "kind") actual.comunidad = v === "community";
  if (clave === "color" && Array.isArray(v) && v.length === 3 && v.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
    actual.color = v as [number, number, number];
  }
  if (typeof v !== "string") return;
  if (clave === "id") actual.id = v;
  else if (clave === "name") actual.nombre = v;
  else if (clave === "publisher") actual.editor = v;
  else if (clave === "repo") actual.repo = v;
  else if (clave === "tagline") actual.lema = v;
  else if (clave === "website" && /^https:\/\/[^\s"<>]+$/.test(v)) actual.sitio = v;
  else if (clave === "icon_url" && /^https:\/\/getartcraft\.com\/launcher-app-icons\/[a-z0-9-]+\.png$/.test(v)) actual.icono = { url: v, sha256: actual.icono?.sha256 ?? "" };
  else if (clave === "icon_sha256" && /^[a-f0-9]{64}$/i.test(v)) actual.icono = { url: actual.icono?.url ?? "", sha256: v.toLowerCase() };
}

function leerCampoFicha(ficha: FichaLauncher, seccion: string, clave: string, v: string, funcion: FuncionLauncher | null, captura: CapturaLauncher | null) {
  if (seccion === "apps.details") {
    if (clave === "headline") ficha.titular = v;
    else if (clave === "about") ficha.acerca = v;
    else if (clave === "platforms") ficha.plataformas = v;
  } else if (seccion === "apps.details.features" && funcion) {
    if (clave === "title") funcion.titulo = v;
    else if (clave === "text") funcion.texto = v;
  } else if (seccion === "apps.details.shots" && captura) {
    if (clave === "key" && /^[a-z0-9_-]+$/.test(v)) captura.clave = v;
    else if (clave === "url" && URL_CAPTURA.test(v)) captura.url = v;
    else if (clave === "caption") captura.leyenda = v;
  }
}

function leerCampoVersion(actual: AppLauncher, clave: string, v: string) {
  if (clave === "version" && /^\d+\.\d+\.\d+$/.test(v)) actual.version = v;
  else if (clave === "published_at" && !Number.isNaN(Date.parse(v))) actual.fecha = v;
  else if (clave === "html_url" && v.startsWith("https://github.com/")) actual.url = v;
}

function leerCampoArchivo(archivo: ArchivoLauncher, clave: string, v: string) {
  if (clave === "name") archivo.name = v;
  else if (clave === "sha256") archivo.sha256 = v.toLowerCase();
}

function depurarApps(apps: AppLauncher[]): AppLauncher[] {
  for (const a of apps) {
    if (a.icono && (!a.icono.url || !a.icono.sha256)) a.icono = null;
    a.ficha.funciones = a.ficha.funciones.filter((f) => f.titulo && f.texto);
    a.ficha.capturas = a.ficha.capturas.filter((c, i, todas) => c.clave && c.url && todas.findIndex((o) => o.clave === c.clave) === i);
  }
  return apps.filter((a) => /^[a-z0-9-]+$/.test(a.id) && a.nombre && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(a.repo));
}

/**
 * Lee del catálogo lo que usa Geeper (función pura). No es un lector de TOML completo: entiende las
 * secciones y las claves de una línea del catálogo del Launcher, e ignora el resto.
 */
export function leerCatalogo(texto: string): AppLauncher[] {
  const apps: AppLauncher[] = [];
  let actual: AppLauncher | null = null;
  let seccion = "";
  let archivo: ArchivoLauncher | null = null;
  let multilinea = false;
  let funcion: FuncionLauncher | null = null;
  let captura: CapturaLauncher | null = null;
  for (const linea of texto.split(/\r?\n/)) {
    if (multilinea) {
      if (linea.includes('"""')) multilinea = false;
      continue;
    }
    const encabezado = /^\s*(\[\[?)([A-Za-z0-9_.]+)\]\]?\s*$/.exec(linea);
    if (encabezado) {
      guardarWeb(actual, archivo);
      archivo = null;
      seccion = encabezado[2]!;
      if (encabezado[1] !== "[[") continue;
      if (seccion === "apps") {
        actual = { id: "", nombre: "", editor: "ArtCraft", repo: "", lema: "", comunidad: false, color: null, version: null, fecha: null, url: null, web: null, icono: null,
          sitio: null, ficha: { titular: "", acerca: "", plataformas: "", funciones: [], capturas: [] } };
        apps.push(actual);
      } else if (seccion === "apps.details.features" && actual) {
        funcion = { titulo: "", texto: "" };
        actual.ficha.funciones.push(funcion);
      } else if (seccion === "apps.details.shots" && actual) {
        captura = { clave: "", url: "", leyenda: "" };
        actual.ficha.capturas.push(captura);
      } else if (seccion === "apps.releases.stable.assets") archivo = {};
      continue;
    }
    const par = /^\s*([A-Za-z0-9_-]+)\s*=\s*(.*)$/.exec(linea);
    if (!par || !actual) continue;
    const clave = par[1]!;
    const crudo = par[2]!;
    if (crudo.trim().startsWith('"""') && !crudo.trim().slice(3).includes('"""')) {
      multilinea = true;
      continue;
    }
    const v = valor(crudo);
    if (seccion === "apps") {
      leerCampoApp(actual, clave, v);
    } else if (typeof v === "string") {
      if (seccion === "apps.releases.stable") leerCampoVersion(actual, clave, v);
      else if (seccion === "apps.releases.stable.assets" && archivo) {
        leerCampoArchivo(archivo, clave, v);
      } else leerCampoFicha(actual.ficha, seccion, clave, v, funcion, captura);
    }
  }
  guardarWeb(actual, archivo);
  return depurarApps(apps);
}

export interface Catalogo {
  apps: AppLauncher[];
  /** Cuándo se comprobó contra getartcraft.com (ISO). */
  comprobado: string;
}

/** Sube cuando leerCatalogo lee algo nuevo (2: los íconos; 3: la ficha y el sitio). */
const LECTOR = 3;
const rutaCopia = () => path.join(dirDatos(), "launcher-catalog.toml");

async function bajar(url: string, maximo: number): Promise<Buffer> {
  const r = await fetch(url, { signal: AbortSignal.timeout(20_000), headers: { "user-agent": "geeper-media" } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const b = Buffer.from(await r.arrayBuffer());
  if (b.length > maximo) throw new Error("demasiado grande");
  return b;
}

const g = globalThis as unknown as { __catalogoLauncher?: { ruta: string; catalogo: Catalogo; hasta: number }; __catalogoLauncherPidiendo?: Promise<Catalogo | null> };

/** La copia en disco, si su firma sigue valiendo. */
async function copiaEnDisco(): Promise<Catalogo | null> {
  try {
    const [bytes, firma, st] = await Promise.all([fs.readFile(rutaCopia()), fs.readFile(`${rutaCopia()}.sig`, "utf8"), fs.stat(rutaCopia())]);
    return firmaValida(bytes, firma) ? { apps: leerCatalogo(bytes.toString("utf8")), comprobado: st.mtime.toISOString() } : null;
  } catch {
    return null;
  }
}

/**
 * El catálogo: el de memoria si es de la última hora; si no, el de getartcraft.com (firmado) y, si no hay
 * red, la última copia buena del disco. `forzar` lo vuelve a pedir ya. null si nunca se pudo leer.
 */
export async function catalogoLauncher(op: { forzar?: boolean } = {}): Promise<Catalogo | null> {
  // La clave lleva la versión del lector: si cambia lo que se lee del catálogo, la copia en memoria no sirve.
  const ruta = `${rutaCopia()}#${LECTOR}`;
  const memoria = g.__catalogoLauncher?.ruta === ruta ? g.__catalogoLauncher : undefined;
  if (memoria && !op.forzar && Date.now() < memoria.hasta) return memoria.catalogo;
  g.__catalogoLauncherPidiendo ??= (async () => {
    try {
      const [bytes, firma] = await Promise.all([bajar(CATALOGO_URL, MAX_CATALOGO), bajar(FIRMA_URL, MAX_FIRMA)]);
      if (!firmaValida(bytes, firma.toString("utf8"))) throw new Error("la firma del catálogo no coincide");
      const catalogo = { apps: leerCatalogo(bytes.toString("utf8")), comprobado: new Date().toISOString() };
      await escribirAtomico(rutaCopia(), bytes);
      await escribirAtomico(`${rutaCopia()}.sig`, firma);
      g.__catalogoLauncher = { ruta, catalogo, hasta: Date.now() + VIGENCIA_MS };
      return catalogo;
    } catch {
      // Sin red (o con un catálogo que no es el firmado): la última copia buena, y se reintenta en 10 min.
      const copia = memoria?.catalogo ?? (await copiaEnDisco());
      if (copia) g.__catalogoLauncher = { ruta, catalogo: copia, hasta: Date.now() + 10 * 60_000 };
      return copia;
    } finally {
      g.__catalogoLauncherPidiendo = undefined;
    }
  })();
  return g.__catalogoLauncherPidiendo;
}
