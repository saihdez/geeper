/**
 * Disco de las webs: `<GEEPER_DATA>/webs/<id>/` con `web.json`, `historial/`, `medios/`, `sitio/`
 * (compilado) y `sitio.zip`. Sin base de datos ni tarjeta. Sólo servidor.
 */
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { zipSync } from "fflate";
import { escribirAtomico } from "../archivos";
import { nombreProhibido } from "../archivos-servibles";
import { fuentesParaProyecto, FUENTES_EN_PROYECTO } from "../fuentes-letra";
import { dirDatos } from "../rutas";
import { aplicar, type Accion } from "./acciones";
import { temaRecomendado } from "./catalogo";
import { compilar, documento } from "./compilar";
import { IdObjetivo, NegocioWeb, SLUG, VERSION, Web } from "./esquema";
import { migrar } from "./migrar";
import { seccionesIniciales } from "./textos";
import { z } from "zod";

const MAX_HISTORIAL = 20;
const MAX_LOGO = 5 * 1024 ** 2;
const MIME: Record<string, string> = { ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".svg": "image/svg+xml" };

export const dirWebs = () => path.join(dirDatos(), "webs");
export function dirWeb(id: string): string {
  if (!SLUG.test(id)) throw new Error("No encontramos esa web.");
  return path.join(dirWebs(), id);
}

export async function leerWeb(id: string): Promise<Web> {
  const crudo = await fs.readFile(path.join(dirWeb(id), "web.json"), "utf8").catch(() => {
    throw new Error("No encontramos esa web.");
  });
  return migrar(JSON.parse(crudo));
}

export async function listarWebs() {
  const ids = await fs.readdir(dirWebs()).catch(() => [] as string[]);
  const webs = await Promise.all(ids.map((id) => leerWeb(id).catch(() => null)));
  return webs
    .filter((w): w is Web => !!w)
    .map((w) => ({ id: w.id, nombre: w.negocio.nombre, tema: w.estilo.tema, elegido: !!w.elegido, actualizada: w.actualizada }))
    .sort((a, b) => b.actualizada.localeCompare(a.actualizada));
}

// ── Compilar ─────────────────────────────────────────────────────────────────────────────────────

/** Los medios de la web como `data:`, para la vista previa de una sola página. */
async function mediosDataUrl(id: string): Promise<Map<string, string>> {
  const dir = path.join(dirWeb(id), "medios");
  const out = new Map<string, string>();
  for (const n of await fs.readdir(dir).catch(() => [] as string[])) {
    const mime = MIME[path.extname(n).toLowerCase()];
    if (mime) out.set(n, `data:${mime};base64,${(await fs.readFile(path.join(dir, n))).toString("base64")}`);
  }
  return out;
}

/** Sólo letras latinas: el resto del abecedario pesaría sin usarse. */
async function letrasIncrustadas(css: string, archivos: Record<string, string>): Promise<string> {
  const reglas = css.split("\n").filter((r) => /-latin\.woff2/.test(r) && !r.includes("italic"));
  const hechas = await Promise.all(
    reglas.map(async (r) => {
      const ruta = /url\("([^"]+)"\)/.exec(r)?.[1];
      const abs = ruta ? archivos[ruta] : undefined;
      if (!ruta || !abs) return "";
      return r.replace(ruta, `data:font/woff2;base64,${(await fs.readFile(abs)).toString("base64")}`).replace("font-display: block", "font-display: swap");
    }),
  );
  return hechas.join("\n");
}

/** La página en un solo archivo, como se verá. `tema` permite mirar un estilo sin elegirlo. */
export async function vistaPrevia(id: string, tema?: Web["estilo"]["tema"]): Promise<string> {
  let web = await leerWeb(id);
  if (tema) web = { ...web, estilo: { ...web.estilo, tema } };
  const medios = await mediosDataUrl(id);
  const piezas = compilar(web, (n) => medios.get(n) ?? null);
  const { css, archivos } = fuentesParaProyecto(piezas.familias);
  return documento(web, piezas, { letrasCss: await letrasIncrustadas(css, archivos) });
}

/** Escribe `sitio/` y `sitio.zip`: lo que se descarga y se publica. No depende de nada de fuera. */
export async function construirSitio(web: Web): Promise<void> {
  const dir = dirWeb(web.id);
  const medios = path.join(dir, "medios");
  const hay = new Set(await fs.readdir(medios).catch(() => [] as string[]));
  const usados = new Set<string>();
  const piezas = compilar(web, (n) => {
    if (!hay.has(n)) return null;
    usados.add(n);
    return `medios/${n}`;
  });
  const letras = fuentesParaProyecto(piezas.familias);
  const archivos: Record<string, Uint8Array> = {
    "index.html": Buffer.from(documento(web, piezas)),
    // fuentes-letra.ts nombra las letras para Hyperframes; aquí cuelgan junto a la hoja.
    "estilos.css": Buffer.from(`${letras.css.split("\n").filter((r) => !r.includes("italic")).join("\n").replaceAll(`${FUENTES_EN_PROYECTO}/`, "fuentes/").replaceAll("font-display: block", "font-display: swap")}\n${piezas.estilos}`),
    "web.js": Buffer.from(piezas.script),
  };
  for (const [destino, origen] of Object.entries(letras.archivos)) {
    if (!destino.includes("italic")) archivos[destino.replace(`${FUENTES_EN_PROYECTO}/`, "fuentes/")] = await fs.readFile(origen);
  }
  for (const n of usados) archivos[`medios/${n}`] = await fs.readFile(path.join(medios, n));

  const nuevo = path.join(dir, `.sitio-${randomBytes(4).toString("hex")}`);
  for (const [rel, datos] of Object.entries(archivos)) {
    await fs.mkdir(path.dirname(path.join(nuevo, rel)), { recursive: true });
    await fs.writeFile(path.join(nuevo, rel), datos);
  }
  await fs.rm(path.join(dir, "sitio"), { recursive: true, force: true });
  await fs.rename(nuevo, path.join(dir, "sitio"));
  await escribirAtomico(path.join(dir, "sitio.zip"), Buffer.from(zipSync(archivos, { level: 6 })));
}

async function guardar(web: Web): Promise<Web> {
  const lista = Web.parse({ ...web, actualizada: new Date().toISOString() });
  await escribirAtomico(path.join(dirWeb(lista.id), "web.json"), JSON.stringify(lista, null, 2));
  await construirSitio(lista);
  return lista;
}

// ── Crear, cambiar, deshacer ─────────────────────────────────────────────────────────────────────

export const NuevaWeb = z.object({
  negocio: NegocioWeb.omit({ logo: true }),
  objetivo: IdObjetivo,
  /** Logo del negocio, relativo a la carpeta de datos (o absoluto dentro de ella). */
  logo: z.string().max(500).optional(),
});
export type NuevaWeb = z.input<typeof NuevaWeb>;

/** Copia el logo a `medios/`; si no es una imagen de la carpeta de datos, la web sale sin él. */
async function copiarLogo(id: string, logo: string): Promise<string | undefined> {
  try {
    const base = await fs.realpath(dirDatos());
    const abs = await fs.realpath(path.resolve(base, logo));
    const rel = path.relative(base, abs);
    const ext = path.extname(abs).toLowerCase();
    if (rel.startsWith("..") || path.isAbsolute(rel) || rel.split(path.sep).some(nombreProhibido) || !MIME[ext]) return undefined;
    if ((await fs.stat(abs)).size > MAX_LOGO) return undefined;
    await fs.mkdir(path.join(dirWeb(id), "medios"), { recursive: true });
    await fs.copyFile(abs, path.join(dirWeb(id), "medios", `logo${ext}`));
    return `logo${ext}`;
  } catch {
    return undefined;
  }
}

export async function crearWeb(entrada: NuevaWeb): Promise<Web> {
  const e = NuevaWeb.parse(entrada);
  const base = e.negocio.nombre.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50);
  const id = `${base || "web"}-${randomBytes(3).toString("hex")}`;
  await fs.mkdir(dirWeb(id), { recursive: true });
  const negocio = { ...e.negocio, logo: e.logo ? await copiarLogo(id, e.logo) : undefined };
  return guardar({
    version: VERSION,
    id,
    negocio,
    objetivo: e.objetivo,
    estilo: { tema: temaRecomendado(negocio.preset), movimiento: "suave" },
    secciones: seccionesIniciales(negocio, e.objetivo),
    actualizada: "",
  });
}

// Dos clics seguidos no deben pisarse: los cambios de una web van en fila.
const filas = new Map<string, Promise<unknown>>();
function enFila<T>(id: string, fn: () => Promise<T>): Promise<T> {
  const turno = (filas.get(id) ?? Promise.resolve()).then(fn, fn);
  filas.set(id, turno.catch(() => {}));
  return turno;
}

const dirHistorial = (id: string) => path.join(dirWeb(id), "historial");
const copiasDe = async (id: string) => (await fs.readdir(dirHistorial(id)).catch(() => [] as string[])).filter((n) => n.endsWith(".json")).sort();

export const hayParaDeshacer = async (id: string) => (await copiasDe(id)).length > 0;

export function cambiarWeb(id: string, accion: Accion): Promise<Web> {
  return enFila(id, async () => {
    const antes = await leerWeb(id);
    const despues = aplicar(antes, accion);
    if (despues === antes) return antes;
    const copias = await copiasDe(id);
    const n = Number(copias.at(-1)?.slice(0, -5) ?? 0) + 1;
    await escribirAtomico(path.join(dirHistorial(id), `${String(n).padStart(8, "0")}.json`), JSON.stringify(antes));
    for (const vieja of copias.slice(0, Math.max(0, copias.length + 1 - MAX_HISTORIAL))) await fs.rm(path.join(dirHistorial(id), vieja), { force: true });
    return guardar(despues);
  });
}

export function deshacerWeb(id: string): Promise<Web> {
  return enFila(id, async () => {
    const ultima = (await copiasDe(id)).at(-1);
    if (!ultima) throw new Error("No hay nada que deshacer.");
    const ruta = path.join(dirHistorial(id), ultima);
    const web = await guardar(migrar(JSON.parse(await fs.readFile(ruta, "utf8"))));
    await fs.rm(ruta, { force: true });
    return web;
  });
}

export const borrarWeb = (id: string) => enFila(id, () => fs.rm(dirWeb(id), { recursive: true, force: true }));
