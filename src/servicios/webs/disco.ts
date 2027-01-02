import { portadaRepo } from "@/lib/webs/desde-repo";
import type { ContenidoRepo, PedidoRepo } from "@/lib/webs/contenido-repo";
import { conFauna, leerFauna, esServicios, leerSubmarino, esContacto, leerCielo, esOceanoInterior, incluirOceano, leerHallazgos, leerOceanoInterior, pieDimerso } from "./oceano";
/**
 * Disco de las webs: `<GEEPER_DATA>/webs/<id>/` con `web.json`, `historial/`, `medios/`, `sitio/`
 * (compilado) y `sitio.zip`. Sin base de datos ni tarjeta. Sólo servidor.
 */
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { zipSync } from "fflate";
import { escribirAtomico } from "@/lib/archivos";
import { nombreProhibido } from "@/lib/archivos-servibles";
import { FAMILIAS_LOCALES, fuentesParaProyecto, FUENTES_EN_PROYECTO } from "@/lib/fuentes-letra";
import { dirDatos } from "@/lib/rutas";
import { aplicar, type Accion } from "@/lib/webs/acciones";
import { tieneAdornos } from "@/lib/webs/limpieza";
import { temaDe, temasPara } from "@/lib/webs/catalogo";
import { compilar, documento } from "@/lib/webs/compilar";
import { bloquesCatalogo, conMedios, Diseno, limpiarDiseno, MAX_PROYECTO, nombreMedioValido, piezasDiseno, prefijoMedios } from "@/lib/webs/diseno";
import type { Recursos } from "@/lib/webs/disenador-ia";
import { conDibujo, dibujoDePartida, dibujosDe } from "@/lib/webs/dibujos";
import { hojaEstilos } from "@/lib/webs/estilos-css";
import { conEstilo, IdObjetivo, NegocioWeb, SLUG, VERSION, Web, type IdEstiloWeb, type Seccion } from "@/lib/webs/esquema";
import { migrar } from "@/lib/webs/migrar";
import { familias404, noEncontrada } from "@/lib/webs/no-encontrada";
import { armarPlantilla, IDS_PLANTILLA, listaPlantillas, RELLENO, type IdPlantilla } from "@/lib/webs/plantillas";
import { conMarca, seccionesIniciales, type PartidaMarca } from "@/lib/webs/textos";
import { seccionesDeContenido } from "@/lib/webs/contenido";
import type { ContenidoWeb } from "@/lib/contenido-web";
import { dirPapelera, nombreEnPapelera } from "@/lib/eliminar-proyecto";
import { partidaDeMarca } from "@/lib/identidad-web";
import { z } from "zod";
import { capturarWeb, compararConOriginal, type Parecido } from "@/lib/craft-replicador";
import { objetivoDe, presetDe } from "../shady/sites";
import { Captura, fondoDeFoto, replica, seccionesParecidas, tituloLimpio } from "@/lib/webs/replica";
import { anotarNegocio } from "@/lib/pertenencia";
import { IdProducto } from "@/lib/productos";
import { paginaProducto } from "@/lib/webs/productos";
import { fichaDelProducto } from "../productos";
import { incluirDibujos, licenciaDibujos } from "./dibujos";
import { copiarSitio, paginaValida, type ProgresoSitio } from "./sitio";
import { formatos } from "./medios";

export async function visorWeb() {
  return fs.readFile(path.join(process.cwd(), "node_modules/@google/model-viewer/dist/model-viewer-umd.min.js"), "utf8");
}

const MAX_HISTORIAL = 20;
const MAX_LOGO = 5 * 1024 ** 2;
export const MIME: Record<string, string> = { ".webp": "image/webp", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".svg": "image/svg+xml", ".gif": "image/gif", ".avif": "image/avif" };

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

const Cobertura = z.object({
  leidas: z.number().int().positive(),
  encontradas: z.number().int().positive(),
  omitidas: z.number().int().nonnegative(),
});

async function coberturaDe(id: string) {
  const archivo = path.join(dirWeb(id), "paginas", "resumen.json");
  return fs.readFile(archivo, "utf8").then(s => Cobertura.parse(JSON.parse(s))).catch(() => undefined);
}

export async function listarWebs() {
  const ids = await fs.readdir(dirWebs()).catch(() => [] as string[]);
  const webs = await Promise.all(ids.map((id) => leerWeb(id).catch(() => null)));
  const lista = webs
    .filter((w): w is Web => !!w)
    .map((w) => ({ id: w.id, nombre: w.negocio.nombre, tema: w.estilo.tema, marca: w.estilo.conMarca && w.estilo.marca ? { fondo: w.estilo.marca.fondo, acento: w.estilo.marca.realce } : undefined, elegido: !!w.elegido, libre: !!w.libre, actualizada: w.actualizada }))
    .sort((a, b) => b.actualizada.localeCompare(a.actualizada));
  return Promise.all(lista.map(async web => web.libre ? { ...web, cobertura: await coberturaDe(web.id) } : web));
}

// ── Compilar ─────────────────────────────────────────────────────────────────────────────────────

/** Los medios de la web como `data:`, para la vista previa de una sola página. */
async function mediosDataUrl(id: string, contenido?: string): Promise<Map<string, string>> {
  const dir = path.join(dirWeb(id), "medios");
  const out = new Map<string, string>();
  for (const n of await fs.readdir(dir).catch(() => [] as string[])) {
    if (contenido && !contenido.includes("medios/" + n)) continue;
    const mime = MIME[path.extname(n).toLowerCase()] ?? formatos[path.extname(n).toLowerCase()];
    if (mime) out.set(n, `data:${mime};base64,${(await fs.readFile(path.join(dir, n))).toString("base64")}`);
  }
  return out;
}

/** Sólo letras latinas: el resto del abecedario pesaría sin usarse. */
async function letrasIncrustadas(css: string, archivos: Record<string, string>): Promise<string> {
  const reglas = css.split("\n").filter((r) => /-latin\.woff2|\.ttf"/.test(r) && !/italic/.test(r));
  const hechas = await Promise.all(
    reglas.map(async (r) => {
      const ruta = /url\("([^"]+)"\)/.exec(r)?.[1];
      const abs = ruta ? archivos[ruta] : undefined;
      if (!ruta || !abs) return "";
      return r.replace(ruta, `data:font/${ruta.endsWith(".ttf") ? "ttf" : "woff2"};base64,${(await fs.readFile(abs)).toString("base64")}`).replace("font-display: block", "font-display: swap");
    }),
  );
  return hechas.join("\n");
}

// Sólo se transfiere la intención pública de cada ruta. Ningún parámetro libre
// de la URL de origen se copia al HTML de la réplica.
async function intencionesDimerso(id: string) {
  const archivo = path.join(dirWeb(id), "paginas", "rutas.json");
  const rutas = await fs.readFile(archivo, "utf8").then(t => JSON.parse(t) as Record<string, string>).catch(() => ({}));
  const mapa = new Map<string, string>();
  for (const [url, pagina] of Object.entries(rutas)) {
    const tema = /^https:\/\/(?:www\.)?dimerso\.com\/(?:es|en)\/contact\?intent=(plan|ai|orders|customers|invoicing|custom)$/.exec(url)?.[1];
    if (tema && typeof pagina === "string") mapa.set(pagina, tema);
  }
  return (p: { cuerpo: string }, pagina: string) => {
    const tema = mapa.get(pagina);
    if (tema) p.cuerpo = p.cuerpo.replace('id="gw-dimerso-contact-form"', 'id="gw-dimerso-contact-form" data-gw-intent="' + tema + '"');
  };
}

/** La página en un solo archivo, como se verá. `tema` permite mirar un estilo sin elegirlo. */
export async function vistaPrevia(id: string, tema?: IdEstiloWeb, pagina = "index.html"): Promise<string> {
  if (!paginaValida.test(pagina)) throw new Error("Página desconocida.");
  let web = await leerWeb(id);
  if (tema) web = conEstilo(web, tema);
  const diseno = web.libre ? pagina === "index.html" ? await leerDiseno(id) : await leerPagina(id, pagina) : null;
  const medios = await mediosDataUrl(id, diseno ? diseno.html + diseno.css : undefined);
  const medio = (n: string) => medios.get(n) ?? null;
  const piezas = diseno ? piezasDiseno(web, diseno, medio, FAMILIAS_LOCALES) : compilar(web, medio);
  if (piezas.cuerpo.includes("gw-dimerso-contact-form")) (await intencionesDimerso(id))(piezas, pagina);
  await incluirOceano(piezas);
  await incluirDibujos(piezas);
  const { css, archivos } = fuentesParaProyecto(piezas.familias);
  piezas.cuerpo = piezas.cuerpo.replace(/ href="((?:index|pagina-\d+)\.html)(?=[#"])/g, ' href="?pagina=$1');
  if (piezas.cuerpo.includes("<model-viewer ")) piezas.script += "\n;" + await visorWeb() + "\n";
  return documento(web, piezas, { letrasCss: await letrasIncrustadas(css, archivos) });
}

async function leerPagina(id: string, pagina: string) {
  if (!paginaValida.test(pagina)) throw new Error("Página desconocida.");
  const archivo = path.join(dirWeb(id), "paginas", pagina + ".json");
  return Diseno.parse(JSON.parse(await fs.readFile(archivo, "utf8")));
}

type Piezas = ReturnType<typeof compilar>;
type Archivos = Record<string, Uint8Array>;

const licenciaVisor = () => fs.readFile(path.join(process.cwd(), "node_modules/@google/model-viewer/LICENSE"));

/** file:// no permite que el visor pida un GLB vecino: se incrusta también en el HTML del ZIP. true si la página usa el visor. */
async function incrustarModelos(piezas: Piezas, usados: Set<string>, medios: string): Promise<boolean> {
  if (!piezas.cuerpo.includes("<model-viewer ")) return false;
  piezas.script += "\n;" + await visorWeb() + "\n";
  for (const n of usados) if (/\.gl(?:b|tf)$/.test(n) && piezas.cuerpo.includes("medios/" + n)) {
    const b = await fs.readFile(path.join(medios, n));
    piezas.cuerpo = piezas.cuerpo.replaceAll("medios/" + n, "data:" + formatos[path.extname(n)] + ";base64," + b.toString("base64"));
  }
  return true;
}

/** Los guiones del arrecife que comparten las páginas interiores: cuándo va cada uno y de dónde sale. En este orden. */
const GUIONES_OCEANO: [string, (cuerpo: string) => boolean, () => Promise<string>][] = [
  ["fauna.js", conFauna, leerFauna],
  ["submarino.js", esServicios, leerSubmarino],
  ["cielo.js", esContacto, leerCielo],
  ["oceano.js", esOceanoInterior, leerOceanoInterior],
  ["hallazgos.js", () => true, leerHallazgos],
];

/** Las demás páginas de una web copiada, cada una en su HTML. */
async function sumarPaginas(web: Web, archivos: Archivos, medio: (n: string) => string | null, usados: Set<string>) {
  const dir = dirWeb(web.id);
  const marcarContacto = await intencionesDimerso(web.id);
  const rutas = await fs.readdir(path.join(dir,"paginas")).catch(() => [] as string[]);
  for (const nombre of rutas) {
    const pagina = nombre.replace(/\.json$/, "");
    if (!paginaValida.test(pagina) || pagina === "index.html") continue;
    const secundaria = await leerPagina(web.id, pagina);
    const p = piezasDiseno(web, secundaria, medio, FAMILIAS_LOCALES);
    marcarContacto(p, pagina);
    // Todas las páginas interiores comparten las fotos y el código del arrecife.
    if (!p.cuerpo.includes("data-gw-oceano") && pieDimerso(p.cuerpo)) {
      for (const [guion, aplica, leer] of GUIONES_OCEANO) {
        if (!aplica(p.cuerpo)) continue;
        archivos[guion] ??= Buffer.from(await leer());
        if (archivos[guion].length) p.cuerpo += `\n<script src="${guion}"></script>`;
      }
    } else await incluirOceano(p);
    await incluirDibujos(p);
    if (await incrustarModelos(p, usados, path.join(dir, "medios"))) archivos["licencia-model-viewer.txt"] ??= await licenciaVisor();
    archivos[pagina] = Buffer.from(documento(web,p,{letrasCss:""}));
  }
}

/** Escribe `sitio/` y `sitio.zip`: lo que se descarga y se publica. No depende de nada de fuera. */
export async function construirSitio(web: Web): Promise<void> {
  const dir = dirWeb(web.id);
  const medios = path.join(dir, "medios");
  const hay = new Set(await fs.readdir(medios).catch(() => [] as string[]));
  const usados = new Set<string>();
  const medio = (n: string) => {
    if (!hay.has(n)) return null;
    usados.add(n);
    return `medios/${n}`;
  };
  const diseno = web.libre ? await leerDiseno(web.id) : null;
  const piezas = diseno ? piezasDiseno(web, diseno, medio, FAMILIAS_LOCALES) : compilar(web, medio);
  await incluirOceano(piezas);
  await incluirDibujos(piezas);
  const letras = fuentesParaProyecto(piezas.familias);
  const conVisor = await incrustarModelos(piezas, usados, medios);
  const archivos: Archivos = {
    "index.html": Buffer.from(documento(web, piezas)),
    // fuentes-letra.ts nombra las letras para Hyperframes; aquí cuelgan junto a la hoja.
    "estilos.css": Buffer.from(`${letras.css.split("\n").filter((r) => !r.includes("italic")).join("\n").replaceAll(`${FUENTES_EN_PROYECTO}/`, "fuentes/").replaceAll("font-display: block", "font-display: swap")}\n${piezas.estilos}`),
    "web.js": Buffer.from(piezas.script),
  };
  if (conVisor) archivos["licencia-model-viewer.txt"] = await licenciaVisor();
  if (dibujosDe(piezas.cuerpo).length) archivos["licencia-dibujo.txt"] = Buffer.from(await licenciaDibujos());
  for (const [destino, origen] of Object.entries(letras.archivos)) {
    if (!destino.includes("italic")) archivos[destino.replace(`${FUENTES_EN_PROYECTO}/`, "fuentes/")] = await fs.readFile(origen);
  }
  // Una copia de otra web no se parece a ningún estilo de Geeper: ahí esta página desentonaría.
  if (!web.origen) {
    const l = fuentesParaProyecto(familias404(web));
    archivos["404.html"] = Buffer.from(noEncontrada(web, await letrasIncrustadas(l.css, l.archivos)));
  }
  if (web.libre) await sumarPaginas(web, archivos, medio, usados);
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
  /** Un producto de la persona (uno de sus repos): la página sale de lo que dice su repo. */
  producto: IdProducto.optional(),
  negocio: NegocioWeb.omit({ logo: true }),
  objetivo: IdObjetivo,
  /** Logo del negocio, relativo a la carpeta de datos (o absoluto dentro de ella). */
  logo: z.string().max(500).optional(),
  /** Marca de «Mi negocio»: la web sale con su identidad. */
  marca: z.string().max(60).optional(),
});
export type NuevaWeb = z.input<typeof NuevaWeb>;

/** Un logo mucho más ancho que alto es el nombre escrito: va grande y sin repetirlo al lado. */
async function esAncho(svg: string): Promise<boolean> {
  const caja = /viewBox=["']([^"']+)["']/.exec(await fs.readFile(svg, "utf8"))?.[1]?.trim().split(/[\s,]+/).map(Number);
  return !!caja && caja.length === 4 && caja[2]! / caja[3]! >= 2.2;
}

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
    const nombre = `logo${ext === ".svg" && (await esAncho(abs)) ? "-ancho" : ""}${ext}`;
    await fs.copyFile(abs, path.join(dirWeb(id), "medios", nombre));
    return nombre;
  } catch {
    return undefined;
  }
}

/**
 * Las secciones de la marca. Si tiene página, salen de lo que dice y muestra; de su parte dentro de la página
 * de su empresa sale la portada. Si no se puede leer, quedan las de partida con lo que ofrece.
 */
async function seccionesDeMarca(id: string, partida: PartidaMarca, iniciales: Seccion[], leer?: LeerPagina): Promise<Seccion[]> {
  const base = conMarca(iniciales, partida);
  if (!partida.url || !leer) return base;
  const medios = path.join(dirWeb(id), "medios");
  await fs.mkdir(medios, { recursive: true });
  try {
    const { bloques, imagenes } = await leer(partida.url, medios);
    const boton = base.find((s) => s.tipo === "portada")?.datos.boton ?? "";
    const leidas = seccionesDeContenido(bloques, partida.aspecto, imagenes, boton);
    const portada = leidas.find((s) => s.tipo === "portada");
    if (!partida.propia) {
      // Su parte dice «Booka», para quién es y qué hace: la primera frase es el título.
      const [, frase, resto] = /^(.{12,90}?[.!?])\s+(.+)$/.exec(portada?.datos.texto ?? "") ?? [];
      return portada ? base.map((s) => (s.tipo === "portada" ? { ...portada, datos: { ...portada.datos, sobretitulo: partida.nombre, ...(frase ? { titulo: frase, texto: resto } : {}), boton } } : s)) : base;
    }
    if (!portada || leidas.length < 3) return base;
    const de = (tipo: Seccion["tipo"]) => base.filter((s) => s.tipo === tipo);
    return [...de("menu"), portada, ...leidas.filter((s) => s !== portada), ...(leidas.some((s) => s.tipo === "llamado") ? [] : de("llamado")), ...de("pie").map((s) => ({ ...s, variante: "columnas" }))];
  } catch (e) {
    console.error("No se pudo leer la página de la marca:", e);
    return base;
  } finally {
    // Los PNG de paso; en la web quedan los WebP.
    for (const n of await fs.readdir(medios).catch(() => [] as string[])) if (/^pagina-\d+\.png$/.test(n)) await fs.rm(path.join(medios, n), { force: true });
  }
}

export type LeerPagina = (url: string, destino: string) => Promise<ContenidoWeb>;

function idNuevo(nombre: string) {
  const base = nombre.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50);
  return `${base || "web"}-${randomBytes(3).toString("hex")}`;
}

export const DesdeBase = z.object({
  baseId: z.string().regex(SLUG),
  nombre: z.string().trim().min(1).max(80),
}).strict();

/** Una revisión independiente. Se recompila antes de aparecer en la lista, sin heredar
 * historial, publicación, trabajos ni archivos generados de la base. */
export function crearDesdeBase(entrada: z.input<typeof DesdeBase>, propietario?: string | null): Promise<Web> {
  const { baseId, nombre } = DesdeBase.parse(entrada);
  return enFila(baseId, async () => {
    const original = await leerWeb(baseId);
    const id = idNuevo(nombre);
    const dir = dirWeb(id);
    const fuente = dirWeb(baseId);
    if (!(await fs.lstat(fuente)).isDirectory()) throw new Error("Base no válida.");
    await fs.mkdir(dir);
    try {
      const entradas = await fs.readdir(fuente);
      for (const n of ["medios", "paginas", "referencia", "diseno.json"]) {
        if (!entradas.includes(n)) continue;
        await fs.cp(path.join(fuente, n), path.join(dir, n), {
          recursive: true,
          filter: async archivo => {
            const stat = await fs.lstat(archivo);
            if (!stat.isFile() && !stat.isDirectory()) throw new Error("La base contiene un archivo no admitido.");
            return true;
          },
        });
      }
      // El editor guarda las URLs de sus imágenes dentro del proyecto, aunque el
      // HTML exportado ya tenga rutas relativas. Evitar que apunten a la base.
      if (entradas.includes("diseno.json")) {
        const json = await fs.readFile(archivoDiseno(id), "utf8");
        if (json.includes(prefijoMedios(baseId))) {
          await escribirAtomico(archivoDiseno(id), json.replaceAll(prefijoMedios(baseId), prefijoMedios(id)));
        }
      }
      if (original.libre && !await leerDiseno(id)) throw new Error("Falta el diseño de la base.");
      const copia = Web.parse({ ...original, id, partida: "copia", negocio: { ...original.negocio, nombre }, actualizada: new Date().toISOString() });
      await construirSitio(copia);
      anotarNegocio(`webs:${id}`, propietario);
      await escribirAtomico(path.join(dir, "web.json"), JSON.stringify(copia, null, 2));
      return copia;
    } catch (error) {
      await fs.rm(dir, { recursive: true, force: true });
      throw error;
    }
  });
}

/** `leer`: cómo se lee la página de la marca (contenido-web.ts); sin él no se abre internet. */
export async function crearWeb(entrada: NuevaWeb, leer?: LeerPagina, propietario?: string | null): Promise<Web> {
  const e = NuevaWeb.parse(entrada);
  const ficha = e.producto ? await fichaDelProducto(e.producto) : null;
  const producto = ficha && paginaProducto(ficha, e.negocio.descripcion ?? "", e.negocio.idioma);
  if (producto) e.negocio = { ...e.negocio, nombre: producto.nombre, descripcion: producto.descripcion || undefined };
  const id = idNuevo(e.negocio.nombre);
  await fs.mkdir(dirWeb(id), { recursive: true });
  if (producto) await escribirAtomico(archivoDiseno(id), JSON.stringify(Diseno.parse(producto)));
  // Con la opción de escribir otro negocio no hay marca: queda en el que está en uso.
  anotarNegocio(`webs:${id}`, e.marca ?? propietario);
  const partida = e.marca ? await partidaDeMarca(e.marca).catch((x: unknown) => (console.error(x), null)) : null;
  const negocio = { ...e.negocio, descripcion: e.negocio.descripcion || partida?.descripcion || undefined, logo: e.logo ? await copiarLogo(id, e.logo) : undefined };
  const secciones = partida ? await seccionesDeMarca(id, partida, seccionesIniciales(negocio, e.objetivo), leer) : seccionesIniciales(negocio, e.objetivo);
  return guardar({
    version: VERSION,
    id,
    negocio,
    objetivo: e.objetivo,
    ...(producto ? { elegido:true, libre:true } : {}),
    estilo: { tema: temasPara(negocio)[0]!, movimiento: "vivo", ...(partida ? { marca: partida.aspecto, conMarca: true } : {}) },
    // La portada de una marca conserva su acomodo; sin marca, el dibujo va al lado del texto.
    secciones: conDibujo(secciones, dibujoDePartida(negocio.preset, e.objetivo), !partida),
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

/** El ZIP en disco es una caché, no una autorización de entrega. Volver a compilar desde
 * la revisión guardada incluye el diseño libre y los medios incluso tras un fallo de disco. */
export function zipVigente(id: string): Promise<Buffer> {
  return enFila(id, async () => {
    const web = await leerWeb(id);
    await construirSitio(web);
    return fs.readFile(path.join(dirWeb(id), "sitio.zip"));
  });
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

/** La quita de la lista. Su carpeta pasa a la papelera de Geeper, de donde se puede recuperar. */
export const borrarWeb = (id: string) =>
  enFila(id, async () => {
    const origen = dirWeb(id);
    await leerWeb(id);
    await fs.mkdir(dirPapelera(), { recursive: true });
    await fs.rename(origen, path.join(dirPapelera(), nombreEnPapelera(`web-${id}`)));
  });

// ── Diseñar a mano (editor visual) ──────────────────────────────────────────────────────────────

const MAX_MEDIO = 8 * 1024 ** 2;
const MAX_DISENOS_ANTERIORES = 5;
const archivoDiseno = (id: string) => path.join(dirWeb(id), "diseno.json");
// Fuera de `historial/`: allí cada `.json` es un `web.json` que «Deshacer» restaura.
const dirDisenosAnteriores = (id: string) => path.join(dirWeb(id), "disenos-anteriores");

export async function leerDiseno(id: string): Promise<Diseno | null> {
  const crudo = await fs.readFile(archivoDiseno(id), "utf8").catch(() => null);
  if (!crudo) return null;
  const d = Diseno.safeParse(JSON.parse(crudo));
  if (!d.success) return null;
  const { proyecto, html, css } = d.data;
  // Reconstruir en memoria solo la cuadrícula antigua intacta. Nunca escribir al abrir.
  if (!Object.keys(proyecto).length && html.startsWith('<section class="r-franja r-b0"><div class="r-dentro"><div class="r-columnas">') &&
      css.includes(".r-columnas{display:grid;gap:24px;grid-template-columns:repeat(auto-fit") && !css.includes(".r-linea{")) {
    try {
      const web = await leerWeb(id);
      if (web.libre && web.origen && web.actualizada === web.origen.fecha) {
        const captura = Captura.parse(JSON.parse(await fs.readFile(path.join(dirReferencia(id), "capture.json"), "utf8")));
        const r = replica(captura, {
          propia: web.origen.propia, negocio: web.negocio, objetivo: web.objetivo,
          familias: FAMILIAS_LOCALES, fondo: /^body\{background:(#[a-f0-9]{6});/i.exec(css)?.[1],
        });
        if (r.html.includes('class="r-filas"')) return { proyecto, html: r.html, css: r.css };
      }
    } catch {
      // Una referencia incompleta no debe impedir abrir la copia guardada.
    }
  }
  return d.data;
}

/** Lo que necesita el editor para abrir: su proyecto guardado o, la primera vez, la web guiada en HTML. */
export async function abrirDiseno(id: string) {
  const web = await leerWeb(id);
  const hay = new Set(await fs.readdir(path.join(dirWeb(id), "medios")).catch(() => [] as string[]));
  const medio = (n: string) => (hay.has(n) ? `${prefijoMedios(id)}${n}` : null);
  const diseno = web.libre ? await leerDiseno(id) : null;
  const rutas = await fs.readFile(path.join(dirWeb(id),"paginas","rutas.json"), "utf8").catch(() => "{}");
  const paginas = Object.entries(JSON.parse(rutas) as Record<string,string>)
    .filter(([,archivo]) => paginaValida.test(archivo))
    .map(([url,archivo]) => ({ archivo, ruta: new URL(url).pathname }))
    .sort((a,b) => a.ruta.localeCompare(b.ruta));
  const fotos = [...hay].filter((n) => n !== web.negocio.logo && nombreMedioValido(n)).sort().map((n) => `${prefijoMedios(id)}${n}`);
  return {
    web,
    paginas,
    plantillas: listaPlantillas(web).map((p) => ({ ...p, ...armarPlantilla(p.id, web, medio, fotos) })),
    proyecto: diseno && Object.keys(diseno.proyecto).length ? diseno.proyecto : null,
    // Sin proyecto del editor: la réplica de otra web (sólo HTML y CSS) o, la primera vez, la web guiada.
    inicial: diseno ? (Object.keys(diseno.proyecto).length ? null : conMedios(`${diseno.html}<style>${diseno.css}</style>`, medio)) : compilar(web, medio).cuerpo,
    bloques: bloquesCatalogo(web, medio),
    familias: FAMILIAS_LOCALES,
  };
}

// GrapesJS puede descartar los fotogramas dentro de @media al serializar.
// Recuperamos únicamente los efectos importados y sus selectores locales.
function efectosImportados(css: string) {
  const inicio = css.indexOf("@media(prefers-reduced-motion:no-preference){@keyframes gwAnim");
  const fin = css.indexOf(".gw0 video[data-gw-fondo]",inicio);
  return inicio >= 0 && fin > inicio ? css.slice(inicio,fin) : "";
}

export function guardarDiseno(id: string, entrada: unknown): Promise<Web> {
  return enFila(id, async () => {
    const d = limpiarDiseno(Diseno.parse(entrada), id);
    if (d.html.includes('class="gw0') && !d.css.includes("@keyframes gwAnim")) {
      const anterior = await leerDiseno(id);
      const efectos = efectosImportados(anterior?.css ?? "");
      if (efectos) d.css = Diseno.shape.css.parse(d.css + "\n" + efectos + ".gw0 video[data-gw-fondo]{pointer-events:none}");
    }
    const json = JSON.stringify(d);
    if (json.length > MAX_PROYECTO) throw new Error("El diseño es demasiado grande. Quita imágenes pegadas o secciones repetidas.");
    const web = await leerWeb(id);
    await escribirAtomico(archivoDiseno(id), json);
    return web.libre ? (await construirSitio(web), web) : guardar({ ...web, libre: true });
  });
}

/** Vuelve a la web guiada. El diseño a mano queda guardado aparte (los últimos 5). */
export function volverAlGuiado(id: string): Promise<Web> {
  return enFila(id, async () => {
    const web = await leerWeb(id);
    const dir = dirDisenosAnteriores(id);
    await fs.mkdir(dir, { recursive: true });
    await fs.rename(archivoDiseno(id), path.join(dir, `${Date.now()}.json`)).catch(() => {});
    const viejos = (await fs.readdir(dir)).filter((n) => n.endsWith(".json")).sort();
    for (const n of viejos.slice(0, Math.max(0, viejos.length - MAX_DISENOS_ANTERIORES))) await fs.rm(path.join(dir, n), { force: true });
    return guardar({ ...web, libre: false });
  });
}

/** El lienzo del editor no corre el código del dibujo: se marca su lugar. */
const DIBUJO_EN_EDITOR = `.dibujo{display:grid;place-items:center;border:1px dashed var(--borde);color:var(--tenue)}.dibujo::before{content:"Aquí va tu dibujo"}`;

/** Letras y estilo elegido, para el lienzo del editor: el diseño se ve con el kit real de la web. */
export async function hojaEditor(id: string): Promise<string> {
  const web = await leerWeb(id);
  const tema = temaDe(web);
  // Todas las que trae Geeper, así cualquier letra elegida en el editor se ve al instante.
  const { css, archivos } = fuentesParaProyecto([...new Set([tema.titulos, tema.texto, ...FAMILIAS_LOCALES])]);
  const efectos = web.libre ? efectosImportados((await leerDiseno(id))?.css ?? "") : "";
  return `${efectos}\n${await letrasIncrustadas(css, archivos)}\n${hojaEstilos(tema, web.negocio.color || undefined)}\n${DIBUJO_EN_EDITOR}`;
}

/** Lo que «Pídeselo a la IA» puede usar: piezas para agregar, páginas listas, fotos y letras. */
export async function recursosIa(id: string): Promise<{ web: Web; recursos: Recursos }> {
  const web = await leerWeb(id);
  const medios = (await listarMedios(id)).filter((n) => n !== web.negocio.logo).map((n) => `${prefijoMedios(id)}${n}`);
  return {
    web,
    recursos: {
      bloques: bloquesCatalogo(web, () => null).map(({ id, nombre, categoria }) => ({ id, nombre, categoria })),
      paginas: listaPlantillas(web).map(({ id, nombre, descripcion }) => ({ id, nombre, descripcion })),
      medios,
      familias: FAMILIAS_LOCALES,
    },
  };
}

export async function listarMedios(id: string): Promise<string[]> {
  await leerWeb(id);
  const nombres = await fs.readdir(path.join(dirWeb(id), "medios")).catch(() => [] as string[]);
  return nombres.filter(nombreMedioValido).sort();
}

export async function leerMedio(id: string, nombre: string): Promise<{ datos: Buffer; mime: string }> {
  if (!nombreMedioValido(nombre) && !/^web-[a-f0-9]{24}\.(glb|gltf|mp4|webm|woff2?)$/.test(nombre)) throw new Error("No encontramos esa imagen.");
  const datos = await fs.readFile(path.join(dirWeb(id), "medios", nombre)).catch(() => {
    throw new Error("No encontramos esa imagen.");
  });
  return { datos, mime: MIME[path.extname(nombre).toLowerCase()] ?? formatos[path.extname(nombre).toLowerCase()]! };
}

/** Guarda una imagen subida desde el editor con un nombre seguro que no pisa otra. */
export async function subirMedio(id: string, nombreOriginal: string, datos: Uint8Array): Promise<string> {
  await leerWeb(id);
  const ext = path.extname(nombreOriginal).toLowerCase();
  if (!MIME[ext]) throw new Error("Sólo se pueden subir imágenes (WebP, PNG, JPG, SVG o GIF).");
  if (datos.byteLength > MAX_MEDIO) throw new Error("La imagen pesa más de 8 MB. Achícala antes de subirla.");
  const base = path.basename(nombreOriginal, path.extname(nombreOriginal)).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "imagen";
  const dir = path.join(dirWeb(id), "medios");
  await fs.mkdir(dir, { recursive: true });
  const usados = new Set(await fs.readdir(dir));
  let nombre = `${base}${ext}`;
  for (let i = 2; usados.has(nombre); i++) nombre = `${base}-${i}${ext}`;
  await fs.writeFile(path.join(dir, nombre), datos, { flag: "wx" });
  return nombre;
}

/** Una plantilla en una sola página, con las letras dentro, para su vista previa. */
export async function vistaPlantilla(id: string, plantilla: string): Promise<string> {
  if (!(IDS_PLANTILLA as readonly string[]).includes(plantilla)) throw new Error("No encontramos esa plantilla.");
  const web = await leerWeb(id);
  const medios = await mediosDataUrl(id);
  const medio = (n: string) => medios.get(n) ?? null;
  const fotos = [...medios.keys()].filter((n) => n !== web.negocio.logo && nombreMedioValido(n)).sort().map((n) => medios.get(n)!);
  const piezas = piezasDiseno(web, armarPlantilla(plantilla as IdPlantilla, web, medio, fotos), medio, FAMILIAS_LOCALES);
  const { css, archivos } = fuentesParaProyecto(piezas.familias);
  return documento(web, piezas, { letrasCss: await letrasIncrustadas(css, archivos) });
}

// Sólo se inspeccionan los archivos de salida. Nunca se solicita una dirección del HTML.
function referencias(contenido: string, css: string) {
  const enlaces = contenido.matchAll(/\s(?:href|src|poster)\s*=\s*["']([^"']+)["']/gi);
  const recursos = (css + contenido).matchAll(/url\(\s*["']?([^"')\s]+)["']?\s*\)/gi);
  return new Set([...enlaces, ...recursos].map(m => m[1]!));
}

function revisarPagina(archivo: string, html: string, archivos: Set<string>, css: string) {
  const faltan = new Set<string>();
  const externos = new Set<string>();
  const contactos = new Set<string>();
  const contenido = html.replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi, "$1");
  for (const valor of referencias(contenido, css)) {
    if (/^(?:mailto|tel):/i.test(valor)) contactos.add(valor.split("?")[0]!.replace(/^\w+:/, ""));
    else if (/^(?:https?:)?\/\//i.test(valor)) {
      const url = URL.parse(valor, "https://local.invalid");
      if (!url) continue;
      if (url.hostname === "wa.me") contactos.add(url.pathname.slice(1));
      else externos.add(url.hostname);
    } else if (!/^\w+:/.test(valor)) {
      const ruta = valor.split(/[?#]/)[0]!.replace(/^\.?\//, "");
      if (ruta && !archivos.has(ruta)) faltan.add(ruta.slice(0, 160));
    }
  }
  const texto = contenido.replace(/<style\b[^>]*>[\s\S]*?<\/style>|<[^>]*>/gi, " ");
  for (const [correo] of texto.matchAll(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi)) contactos.add(correo);
  const precios = /(?:[₡$€]|\b(?:USD|CRC|EUR))\s*\d|\d\s*(?:€|USD|CRC|EUR)\b/i.test(texto);
  return { archivo, precios, contactos: [...contactos], externos: [...externos], faltan: [...faltan] };
}

export async function revisarSitio(web: Web) {
  const dir = path.join(dirWeb(web.id), "sitio");
  const archivos = new Set<string>();
  for (const f of await fs.readdir(dir, { recursive: true, withFileTypes: true })) {
    if (f.isFile()) archivos.add(path.relative(dir, path.join(f.parentPath, f.name)).split(path.sep).join("/"));
  }
  const css = archivos.has("estilos.css") ? await fs.readFile(path.join(dir, "estilos.css"), "utf8") : "";
  const paginas = [];
  for (const archivo of [...archivos].sort()) {
    if (!paginaValida.test(archivo)) continue;
    paginas.push(revisarPagina(archivo, await fs.readFile(path.join(dir, archivo), "utf8"), archivos, archivo === "index.html" ? css : ""));
  }
  return { paginas, omitidas: (await coberturaDe(web.id))?.omitidas, faltaInicio: !archivos.has("index.html") };
}

/** Qué queda por mirar en el diseño a mano: textos o fotos de ejemplo, y emojis o «!!» (en una copia de su propia web, no). */
export async function revisarDiseno(web: Web): Promise<{ relleno: boolean; adornos: boolean }> {
  const html = web.libre ? (await leerDiseno(web.id))?.html ?? "" : "";
  return { relleno: RELLENO.test(html), adornos: !web.origen?.propia && tieneAdornos(html.replace(/<[^>]*>/g, " ")) };
}

// ── Partir de otra web (replicador de Craft Anything) ───────────────────────────────────────────

export const DesdeOtraWeb = z.object({
  url: z.string().trim().min(4, "Pega la dirección de la web.").max(2000).transform((u) => (/^https?:\/\//i.test(u) ? u : `https://${u}`)),
  /** La web es de la persona: se importan los textos y recursos visibles. */
  propia: z.boolean().default(false),
  /** Nombre del negocio; si falta, el título de la web (si es suya) o «Mi web». */
  nombre: z.string().trim().max(80).optional(),
  idioma: z.string().max(10).default("es"),
});
export type DesdeOtraWeb = z.input<typeof DesdeOtraWeb>;

const dirReferencia = (id: string) => path.join(dirWeb(id), "referencia");
const FOTOS_REFERENCIA = /^(screenshot|noise)-\d{3,4}\.png$/;

/**
 * Captura la web con Craft Anything y crea una web de Geeper que se le parece: la réplica abierta en el
 * editor a mano y, por detrás, la versión guiada. La captura queda en `referencia/` para comparar después.
 */
export async function crearWebDesdeOtra(entrada: DesdeOtraWeb, progreso?: (p: ProgresoSitio) => void, propietario?: string | null): Promise<Web> {
  const e = DesdeOtraWeb.parse(entrada);
  const tmp = path.join(dirWebs(), `.captura-${randomBytes(4).toString("hex")}`);
  try {
    const cap = await capturarWeb(e.url, tmp);
    const captura = Captura.parse(JSON.parse(await fs.readFile(path.join(tmp, "capture.json"), "utf8")));
    const foto = await fs.readFile(path.join(tmp, "screenshot-1440.png")).catch(() => null);
    const titulo = tituloLimpio(captura.title || cap.titulo);
    const nombre = e.nombre || (e.propia && titulo) || (e.idioma === "en" ? "My website" : "Mi web");
    const resumen = `${titulo} ${captura.text}`.slice(0, 2000);
    const negocio = NegocioWeb.parse({ nombre, preset: presetDe(resumen), idioma: e.idioma });
    const objetivo = objetivoDe(resumen);
    const base = nombre.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50);
    const id = `${base || "web"}-${randomBytes(3).toString("hex")}`;
    const r = replica(captura, { propia: e.propia, negocio, objetivo, familias: FAMILIAS_LOCALES, fondo: foto ? fondoDeFoto(foto) : null });
    const medios = path.join(tmp, "medios");
    const diseno = e.propia ? await copiarSitio(cap.url, tmp, progreso) : { proyecto: {}, html: r.html, css: r.css };
    await fs.mkdir(dirWeb(id), { recursive: true });
    if (e.propia) {
      await fs.rename(medios, path.join(dirWeb(id), "medios"));
      await fs.rename(path.join(tmp,"paginas"),path.join(dirWeb(id),"paginas"));
    }
    await fs.mkdir(dirReferencia(id), { recursive: true });
    anotarNegocio(`webs:${id}`, propietario);
    for (const n of await fs.readdir(tmp)) {
      if (n === "capture.json" || FOTOS_REFERENCIA.test(n)) await fs.copyFile(path.join(tmp, n), path.join(dirReferencia(id), n));
    }
    await escribirAtomico(archivoDiseno(id), JSON.stringify(diseno));
    return guardar({
      version: VERSION,
      id,
      negocio: { ...negocio, ...(r.analisis.acento ? { color: r.analisis.acento } : {}) },
      objetivo,
      estilo: { tema: r.analisis.tema, movimiento: "suave" },
      secciones: seccionesParecidas(captura, { propia: e.propia, negocio, objetivo }),
      elegido: true,
      libre: true,
      origen: { url: cap.url.slice(0, 2000), titulo: titulo.slice(0, 200), propia: e.propia, fecha: new Date().toISOString() },
      actualizada: "",
    });
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
}

/** Una foto de la web original (para ver lado a lado). */
export async function leerReferencia(id: string, nombre: string): Promise<Buffer> {
  if (!FOTOS_REFERENCIA.test(nombre) || nombre.startsWith("noise")) throw new Error("No encontramos esa imagen.");
  return fs.readFile(path.join(dirReferencia(id), nombre)).catch(() => {
    throw new Error("No encontramos esa imagen.");
  });
}

/** El paso «Revisar» del replicador: cuánto se parece hoy la web a la original, en computadora y teléfono. */
export async function compararConReferencia(id: string): Promise<Parecido[]> {
  const web = await leerWeb(id);
  if (!web.origen) throw new Error("Esta web no salió de otra: no hay con qué compararla.");
  const html = await vistaPrevia(id);
  const tmp = path.join(dirWebs(), `.comparar-${randomBytes(4).toString("hex")}`);
  try {
    return await compararConOriginal(html, dirReferencia(id), tmp);
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
}

/** La referencia aporta dirección visual. Ninguna página, contacto ni publicación se hereda. */
export function adaptarDesdeRepo(pedido: PedidoRepo, contenido: ContenidoRepo, propietario: string | null) {
  return enFila(pedido.baseId, async () => {
    const base = await leerWeb(pedido.baseId);
    const id = idNuevo(pedido.nombre);
    const dir = dirWeb(id);
    const modelo = base.libre ? await leerDiseno(base.id) : null;
    const { fuentes, diseno } = portadaRepo(base, modelo, pedido, contenido);
    const negocio = NegocioWeb.parse({ nombre: pedido.nombre, descripcion: contenido.descripcion,
      color: base.negocio.color, correo: pedido.correo });
    const web = Web.parse({ id, negocio, partida: "repositorio", version: VERSION, objetivo: "escriban",
      estilo: { tema: base.estilo.tema, movimiento: "suave" }, libre: true, elegido: true,
      secciones: seccionesIniciales(negocio, "escriban"), actualizada: new Date().toISOString() });
    await fs.mkdir(dir);
    try {
      const medios = path.join(dirWeb(base.id), "medios");
      if (fuentes.size) {
        if (!(await fs.lstat(medios)).isDirectory()) throw new Error("Faltan las fuentes de la base.");
        await fs.mkdir(path.join(dir, "medios"));
        for (const archivo of fuentes) {
          const origen = path.join(medios, archivo);
          if (!(await fs.lstat(origen)).isFile()) throw new Error("Fuente de diseño no válida.");
          await fs.copyFile(origen, path.join(dir, "medios", archivo));
        }
      }
      await escribirAtomico(archivoDiseno(id), JSON.stringify(Diseno.parse(diseno)));
      await construirSitio(web);
      anotarNegocio(`webs:${id}`, propietario);
      await escribirAtomico(path.join(dir, "web.json"), JSON.stringify(web, null, 2));
      return web;
    } catch (error) {
      await fs.rm(dir, { recursive: true, force: true });
      throw error;
    }
  });
}
