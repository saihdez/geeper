/**
 * Letras de Google Fonts, como la pestaña «Fuentes» del ArtCraft Launcher: el catálogo entero para elegir,
 * instalar las que quieras y marcar favoritas. Todas son libres (OFL, Apache o UFL) y gratis.
 *
 * - El catálogo sale de fonts.google.com/metadata/fonts y queda en `<datos>/letras/catalogo.json`: sin
 *   internet se usa esa copia. Sólo entran las familias con letras latinas (las demás no escriben español).
 * - Instalar baja los TTF de cada peso desde fonts.gstatic.com a `<datos>/letras/<slug>/` con su
 *   `familia.json`. Desde ahí las usan los videos, las webs y la pantalla (fuentes-letra.ts y
 *   /api/fuentes/css), sin volver a pedirlas a Google.
 *
 * Sólo para el servidor (lee y escribe el disco).
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { escribirAtomico } from "./archivos";
import { dirDatos } from "./rutas";

export const CATALOGO_FUENTES_URL = "https://fonts.google.com/metadata/fonts";
const CSS_URL = "https://fonts.googleapis.com/css2";
/** Un día: Google suma familias de a pocas. */
const VIGENCIA_MS = 24 * 60 * 60 * 1000;
const MAX_ARCHIVO = 15 * 1024 * 1024;
const MAX_FAMILIA = 80 * 1024 * 1024;

export const CATEGORIAS = ["sans", "serif", "display", "mano", "mono"] as const;
export type Categoria = (typeof CATEGORIAS)[number];
const DE_GOOGLE: Record<string, Categoria> = {
  "Sans Serif": "sans", Serif: "serif", Display: "display", Handwriting: "mano", Monospace: "mono",
};

export interface FuenteCatalogo {
  familia: string;
  categoria: Categoria;
  /** Pesos y cursivas tal como los nombra Google: «400», «400i», «700»… */
  variantes: string[];
  variable: boolean;
  /** Puesto en «Lo más usado» (1 = la más usada). */
  popular: number;
  /** Puesto en «En alza». */
  tendencia: number;
  /** Cuándo llegó a Google Fonts (AAAA-MM-DD). */
  agregada: string;
}

export interface CaraInstalada { estilo: "normal" | "italic"; peso: number; archivo: string }
export interface FuenteInstalada { familia: string; slug: string; caras: CaraInstalada[]; instalada: string }

export const dirLetras = () => path.join(dirDatos(), "letras");
export const slugFamilia = (familia: string) => familia.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Lee el JSON de metadata de Google (empieza con «)]}'» a veces) y deja sólo lo que sirve (función pura). */
export function leerMetadata(texto: string): FuenteCatalogo[] {
  const inicio = texto.indexOf("{");
  if (inicio < 0) throw new Error("El catálogo de Google Fonts no tiene el formato esperado.");
  const datos = JSON.parse(texto.slice(inicio)) as { familyMetadataList?: unknown };
  if (!Array.isArray(datos.familyMetadataList)) throw new Error("El catálogo de Google Fonts no trae familias.");
  const lista: FuenteCatalogo[] = [];
  for (const f of datos.familyMetadataList as Record<string, unknown>[]) {
    const familia = typeof f.family === "string" ? f.family.trim() : "";
    const categoria = DE_GOOGLE[String(f.category)];
    const subsets = Array.isArray(f.subsets) ? f.subsets : [];
    const fonts = f.fonts && typeof f.fonts === "object" ? Object.keys(f.fonts) : [];
    const variantes = fonts.filter((v) => /^[1-9]00i?$/.test(v)).sort(ordenVariante);
    // Sin letras latinas no escribe «Haz tuyo cada píxel»; Adobe Blank no dibuja nada a propósito.
    if (!familia || !categoria || !subsets.includes("latin") || variantes.length === 0 || /blank/i.test(familia)) continue;
    lista.push({
      familia, categoria, variantes,
      variable: Array.isArray(f.axes) && f.axes.length > 0,
      popular: Number(f.popularity) || 99_999,
      tendencia: Number(f.trending) || 99_999,
      agregada: typeof f.dateAdded === "string" ? f.dateAdded : "",
    });
  }
  return lista.sort((a, b) => a.familia.localeCompare(b.familia, "en"));
}

/** «400» antes que «400i», y por peso. */
function ordenVariante(a: string, b: string) {
  const pa = parseInt(a, 10), pb = parseInt(b, 10);
  return pa !== pb ? pa - pb : Number(a.endsWith("i")) - Number(b.endsWith("i"));
}

let enMemoria: { lista: FuenteCatalogo[]; comprobado: string } | null = null;
let pidiendo: Promise<{ lista: FuenteCatalogo[]; comprobado: string } | null> | null = null;

/** El catálogo: de memoria, del disco si tiene menos de un día, o de Google. null si nunca se pudo bajar. */
export async function catalogoFuentes(opciones: { forzar?: boolean } = {}): Promise<{ lista: FuenteCatalogo[]; comprobado: string } | null> {
  const copia = path.join(dirLetras(), "catalogo.json");
  const fresco = (c: { comprobado: string }) => Date.now() - Date.parse(c.comprobado) < VIGENCIA_MS;
  if (!opciones.forzar && enMemoria && fresco(enMemoria)) return enMemoria;
  const enDisco = await fs.readFile(copia, "utf8").then((t) => JSON.parse(t) as { lista: FuenteCatalogo[]; comprobado: string }, () => null);
  if (!opciones.forzar && enDisco?.lista?.length && fresco(enDisco)) return (enMemoria = enDisco);
  pidiendo ??= (async () => {
    try {
      const r = await fetch(CATALOGO_FUENTES_URL, { signal: AbortSignal.timeout(20_000), headers: { "user-agent": "geeper-letras" } });
      if (!r.ok) throw new Error(`Google Fonts respondió ${r.status}`);
      const lista = leerMetadata(await r.text());
      if (lista.length < 100) throw new Error("El catálogo de Google Fonts llegó incompleto.");
      const nuevo = { lista, comprobado: new Date().toISOString() };
      await escribirAtomico(copia, JSON.stringify(nuevo));
      return (enMemoria = nuevo);
    } catch {
      // Sin internet: la copia vieja sirve igual.
      return enDisco?.lista?.length ? (enMemoria = enDisco) : null;
    } finally {
      pidiendo = null;
    }
  })();
  return pidiendo;
}

/** La dirección del CSS de Google con todos los pesos de la familia (función pura). */
export function urlCssFamilia(f: Pick<FuenteCatalogo, "familia" | "variantes">): string {
  const tuplas = f.variantes.map((v) => `${v.endsWith("i") ? 1 : 0},${parseInt(v, 10)}`);
  const orden = [...new Set(tuplas)].sort((a, b) => (a[0] !== b[0] ? a.localeCompare(b) : parseInt(a.slice(2), 10) - parseInt(b.slice(2), 10)));
  const nombre = encodeURIComponent(f.familia).replace(/%20/g, "+");
  return `${CSS_URL}?family=${nombre}:ital,wght@${orden.join(";")}`;
}

/** Las caras de un CSS de Google: estilo, peso y la dirección del TTF (sólo de fonts.gstatic.com) (función pura). */
export function carasDelCss(css: string): { estilo: "normal" | "italic"; peso: number; url: string }[] {
  const caras: { estilo: "normal" | "italic"; peso: number; url: string }[] = [];
  for (const bloque of css.split("@font-face").slice(1)) {
    const estilo = /font-style:\s*italic/.test(bloque) ? "italic" : "normal";
    const peso = parseInt(/font-weight:\s*(\d+)/.exec(bloque)?.[1] ?? "", 10);
    const url = /src:\s*url\((https:\/\/fonts\.gstatic\.com\/[^)\s]+)\)/.exec(bloque)?.[1];
    if (url && peso >= 100 && peso <= 900 && !caras.some((c) => c.estilo === estilo && c.peso === peso)) caras.push({ estilo, peso, url });
  }
  return caras;
}

/** ¿Son bytes de una letra TrueType u OpenType? (función pura). */
export function esArchivoLetra(b: Buffer): boolean {
  if (b.length < 12 || b.length > MAX_ARCHIVO) return false;
  const m = b.readUInt32BE(0);
  return m === 0x00010000 || m === 0x4f54544f /* OTTO */ || m === 0x74727565 /* true */;
}

const leerFamilia = (slug: string): FuenteInstalada | null => {
  try {
    const f = JSON.parse(readFileSync(path.join(dirLetras(), slug, "familia.json"), "utf8")) as FuenteInstalada;
    return f.caras.every((c) => existsSync(path.join(dirLetras(), slug, c.archivo))) ? f : null;
  } catch {
    return null;
  }
};

/** Las familias instaladas en esta PC (síncrono: lo usa el compilador). */
export function fuentesInstaladas(): FuenteInstalada[] {
  const dir = dirLetras();
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^[a-z0-9-]+$/.test(d.name))
    .map((d) => leerFamilia(d.name))
    .filter((f): f is FuenteInstalada => !!f)
    .sort((a, b) => a.familia.localeCompare(b.familia, "en"));
}

export function fuenteInstalada(familia: string): FuenteInstalada | null {
  const slug = slugFamilia(familia);
  const f = slug ? leerFamilia(slug) : null;
  return f && f.familia.toLowerCase() === familia.trim().toLowerCase() ? f : null;
}

const instalando = new Map<string, Promise<FuenteInstalada>>();

/** Baja todos los pesos de la familia y la deja lista para usar. */
export async function instalarFuente(familia: string): Promise<FuenteInstalada> {
  const cat = await catalogoFuentes();
  const f = cat?.lista.find((x) => x.familia.toLowerCase() === familia.trim().toLowerCase());
  if (!f) throw new Error(cat ? "Esa letra no está en Google Fonts." : "No se pudo leer el catálogo de letras: revisa la conexión a internet.");
  const ya = fuenteInstalada(f.familia);
  if (ya) return ya;
  const slug = slugFamilia(f.familia);
  let p = instalando.get(slug);
  if (!p) {
    p = (async () => {
      const r = await fetch(urlCssFamilia(f), { signal: AbortSignal.timeout(20_000), headers: { "user-agent": "geeper-letras" } });
      if (!r.ok) throw new Error("Google Fonts no entregó esa letra. Prueba otra vez en un rato.");
      const caras = carasDelCss(await r.text());
      if (caras.length === 0) throw new Error("Google Fonts no entregó archivos para esa letra.");
      const dir = path.join(dirLetras(), slug);
      const tmp = `${dir}.bajando-${process.pid}`;
      await fs.rm(tmp, { recursive: true, force: true });
      await fs.mkdir(tmp, { recursive: true });
      try {
        let total = 0;
        const hechas: CaraInstalada[] = [];
        for (const c of caras) {
          const b = await fetch(c.url, { signal: AbortSignal.timeout(60_000) }).then(async (x) => (x.ok ? Buffer.from(await x.arrayBuffer()) : null));
          if (!b || !esArchivoLetra(b)) throw new Error("Un archivo de la letra llegó dañado. Prueba otra vez.");
          total += b.length;
          if (total > MAX_FAMILIA) throw new Error("Esa letra pesa demasiado para instalarla.");
          const archivo = `${c.peso}${c.estilo === "italic" ? "i" : ""}.ttf`;
          await fs.writeFile(path.join(tmp, archivo), b);
          hechas.push({ estilo: c.estilo, peso: c.peso, archivo });
        }
        const lista: FuenteInstalada = { familia: f.familia, slug, caras: hechas, instalada: new Date().toISOString() };
        await fs.writeFile(path.join(tmp, "familia.json"), JSON.stringify(lista, null, 2));
        await fs.rm(dir, { recursive: true, force: true });
        await fs.rename(tmp, dir);
        return lista;
      } catch (e) {
        await fs.rm(tmp, { recursive: true, force: true });
        throw e;
      }
    })().finally(() => instalando.delete(slug));
    instalando.set(slug, p);
  }
  return p;
}

export async function quitarFuente(familia: string): Promise<void> {
  const f = fuenteInstalada(familia);
  if (f) await fs.rm(path.join(dirLetras(), f.slug), { recursive: true, force: true });
}

const rutaFavoritas = () => path.join(dirLetras(), "favoritas.json");

export async function favoritasFuentes(): Promise<string[]> {
  const l = await fs.readFile(rutaFavoritas(), "utf8").then((t) => JSON.parse(t) as unknown, () => []);
  return Array.isArray(l) ? l.filter((x): x is string => typeof x === "string").slice(0, 5000) : [];
}

export async function marcarFavorita(familia: string, favorita: boolean): Promise<string[]> {
  const actual = await favoritasFuentes();
  const sin = actual.filter((x) => x.toLowerCase() !== familia.trim().toLowerCase());
  const nueva = favorita ? [...sin, familia.trim()] : sin;
  await escribirAtomico(rutaFavoritas(), JSON.stringify(nueva));
  return nueva;
}

/** Los @font-face de las familias instaladas, apuntando a `base`/<slug>/<archivo> (función pura). */
export function cssInstaladas(fuentes: FuenteInstalada[], base: string): string {
  return fuentes
    .flatMap((f) => f.caras.map((c) =>
      `@font-face { font-family: "${f.familia.replace(/"/g, "")}"; font-style: ${c.estilo}; font-weight: ${c.peso}; font-display: swap; ` +
      `src: url("${base}/${f.slug}/${c.archivo}") format("truetype"); }`))
    .join("\n");
}
