/**
 * Fotos y sonidos libres de internet: qué licencias se aceptan, cómo se lee lo que responden Openverse
 * (api.openverse.org) y Wikimedia Commons, qué foto conviene para una escena y qué crédito lleva. Puro: lo que sale
 * a internet está en src/servicios/medios-libres.ts.
 *
 * Sólo entran CC0, dominio público y CC BY. Las que prohíben cambiar la obra o usarla para vender (ND, NC) no sirven
 * para un video, y las «compartir igual» (SA) podrían obligar a publicar el video entero con esa licencia.
 */
import { z } from "zod";
import type { Formato } from "./esquema";

export type TipoLibre = "imagen" | "audio";
export type UsoAudio = "musica" | "efecto";
export type LicenciaLibre = "cc0" | "pdm" | "by";

export interface MedioLibre {
  /** `ov-<uuid>` o `cm-<número>`. */
  id: string;
  tipo: TipoLibre;
  titulo: string;
  autor: string | null;
  /** La página de la obra, para comprobar su licencia. */
  pagina: string;
  licencia: LicenciaLibre;
  /** «CC BY 4.0», «CC0 1.0», «Dominio público». */
  licenciaNombre: string;
  licenciaUrl: string;
  fuente: string;
  ancho: number | null;
  alto: number | null;
  segundos: number | null;
  /** Una lámina, un cuadro o una foto antigua de un archivo: sirve si alguien la elige, no sola. */
  deArchivo?: boolean;
}
/** Con las direcciones de los archivos: sólo en el servidor. */
export interface MedioLibreServidor extends MedioLibre {
  archivo: string;
  miniatura: string | null;
}

export const ES_ID_LIBRE = /^(?:ov-[0-9a-f-]{36}|cm-\d{1,12})$/;
export const ES_BUSQUEDA = /^[0-9a-f]{24}$/;

export const PedidoBusqueda = z.object({
  q: z.string().trim().min(2, "Escribe qué buscas.").max(120),
  tipo: z.enum(["imagen", "audio"]).default("imagen"),
  uso: z.enum(["musica", "efecto"]).optional(),
  /** Sólo lo que no pide nombrar al autor (CC0 y dominio público). */
  sinCredito: z.boolean().default(false),
  pagina: z.number().int().min(1).max(8).default(1),
});
export type PedidoBusqueda = z.infer<typeof PedidoBusqueda>;

const NOMBRE_FUENTE: Record<string, string> = {
  wikimedia: "Wikimedia Commons", wikimedia_audio: "Wikimedia Commons", flickr: "Flickr", freesound: "Freesound", jamendo: "Jamendo",
  stocksnap: "StockSnap", rawpixel: "rawpixel", nasa: "NASA", met: "The Met",
};
/** Lo que en verdad mide el archivo que entregan: Openverse anuncia el tamaño del original, que estas webs no dan. */
const LADO_ENTREGADO: Record<string, number> = { stocksnap: 960, rawpixel: 1024 };

/** El texto de un HTML corto (los autores de Commons vienen con enlaces). */
export function textoPlano(html: string): string {
  const letras: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', nbsp: " ", "#39": "'", "#039": "'" };
  return html.replace(/<[^>]*>/g, " ").replace(/&(#?\w+);/g, (t, c: string) => letras[c] ?? t).replace(/\s+/g, " ").trim();
}
const corto = (t: string, max: number) => (t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t);
const esHttps = (u: string) => URL.canParse(u) && new URL(u).protocol === "https:";

function licenciaDe(slug: LicenciaLibre, version: string | null): Pick<MedioLibre, "licencia" | "licenciaNombre" | "licenciaUrl"> {
  if (slug === "cc0") return { licencia: slug, licenciaNombre: "CC0 1.0", licenciaUrl: "https://creativecommons.org/publicdomain/zero/1.0/" };
  if (slug === "pdm") return { licencia: slug, licenciaNombre: "Dominio público", licenciaUrl: "https://creativecommons.org/publicdomain/mark/1.0/" };
  const v = version && /^\d\.\d$/.test(version) ? version : "4.0";
  return { licencia: slug, licenciaNombre: `CC BY ${v}`, licenciaUrl: `https://creativecommons.org/licenses/by/${v}/` };
}

const ItemOv = z.object({
  id: z.string().uuid(), title: z.string().nullish(), creator: z.string().nullish(), foreign_landing_url: z.string(), url: z.string(),
  license: z.string(), license_version: z.string().nullish(), source: z.string().nullish(), filetype: z.string().nullish(),
  width: z.number().nullish(), height: z.number().nullish(), duration: z.number().nullish(), thumbnail: z.string().nullish(),
  mature: z.boolean().nullish(), unstable__sensitivity: z.array(z.string()).nullish(),
});

/** Con licencia que sirve, direcciones seguras y apto para todo público. */
function sirveOv(m: z.infer<typeof ItemOv>, tipo: TipoLibre): boolean {
  if (m.mature || m.unstable__sensitivity?.length || !["cc0", "pdm", "by"].includes(m.license)) return false;
  return esHttps(m.url) && esHttps(m.foreign_landing_url) && !(tipo === "imagen" && m.filetype === "svg");
}

/** Lo que mide el archivo que entregan, no el original. */
function medidasOv({ source, width, height }: z.infer<typeof ItemOv>): Pick<MedioLibre, "ancho" | "alto"> {
  const lado = LADO_ENTREGADO[source ?? ""];
  const escala = lado && width && height ? Math.min(1, lado / Math.max(width, height)) : 1;
  return { ancho: width ? Math.round(width * escala) : null, alto: height ? Math.round(height * escala) : null };
}

/** Una página de resultados de Openverse. */
export function deOpenverse(datos: unknown, tipo: TipoLibre): MedioLibreServidor[] {
  const lista = z.object({ results: z.array(z.unknown()) }).safeParse(datos);
  if (!lista.success) return [];
  return lista.data.results.flatMap((x): MedioLibreServidor[] => {
    const r = ItemOv.safeParse(x);
    if (!r.success || !sirveOv(r.data, tipo)) return [];
    const m = r.data;
    return [{
      id: `ov-${m.id}`, tipo, titulo: corto(textoPlano(m.title ?? ""), 90), autor: corto(textoPlano(m.creator ?? ""), 80) || null, pagina: m.foreign_landing_url,
      ...licenciaDe(m.license as LicenciaLibre, m.license_version ?? null),
      fuente: NOMBRE_FUENTE[m.source ?? ""] ?? m.source ?? "Openverse",
      ...medidasOv(m),
      segundos: m.duration ? m.duration / 1000 : null, archivo: m.url, miniatura: tipo === "imagen" ? (m.thumbnail ?? null) : null,
    }];
  });
}

const Valor = z.object({ value: z.union([z.string(), z.number()]) }).transform((x) => String(x.value));
const PaginaCm = z.object({
  pageid: z.number(), title: z.string(), index: z.number().default(0),
  imageinfo: z.array(z.object({
    url: z.string(), descriptionurl: z.string(), thumburl: z.string().optional(), mime: z.string(), size: z.number(),
    width: z.number().default(0), height: z.number().default(0), duration: z.number().optional(),
    extmetadata: z.record(z.string(), z.unknown()).default({}),
  })).min(1),
});
/** Los archivos más pesados no se bajan: hay de sobra más livianos. */
export const MAX_BYTES_LIBRE = 40_000_000;
const DELICADO = /\b(nud(?:e|es|ity|ist)|naked|sex(?:ual)?|erotic|porn\w*|genital\w*|penis|vagina\w*|corpse|cadaver|autopsy|gore|suicide|execution|swastika|nazi\w*)\b/i;

const DE_ARCHIVO = /national archives|wellcome|library of congress|\bscan(?:s|ned)?\b|engravings|paintings|postcards|drawings|manuscripts|lithographs|black and white|historical (?:images|photographs)|1[89]\d\d(?:s)? photographs|photographs (?:from|taken in) (?:the )?1[89]/i;

/** «CC BY 4.0» → by; las demás licencias, null. */
export function licenciaCommons(nombre: string): ReturnType<typeof licenciaDe> | null {
  const l = nombre.trim();
  if (/^cc[ -]?0\b/i.test(l)) return licenciaDe("cc0", null);
  if (/^public domain$/i.test(l)) return licenciaDe("pdm", null);
  const by = /^cc[ -]by[ -](\d\.\d)$/i.exec(l);
  return by ? licenciaDe("by", by[1]!) : null;
}

/**
 * De dónde se baja una foto de Commons: su versión reducida, que es la que Wikimedia pide usar a los programas (los originales
 * los frena enseguida). Sólo hace ciertas medidas.
 */
function reducida(miniatura: string | undefined, ancho: number): string | null {
  const medida = ancho <= 1280 ? 1280 : ancho <= 1920 ? 1920 : 3840;
  return miniatura && /\/\d+px-/.test(miniatura) ? miniatura.replace(/\/\d+px-/, `/${medida}px-`) : null;
}

/** Lo mismo con un sonido: su copia en mp3, que Commons hace de todo lo que no lo es. */
function enMp3(archivo: string, mime: string): string {
  const [u] = archivo.split("?") as [string];
  return mime === "audio/mpeg" || !u.includes("/commons/") ? archivo : `${u.replace("/commons/", "/commons/transcoded/")}/${u.slice(u.lastIndexOf("/") + 1)}.mp3`;
}

/** Una página de resultados de Wikimedia Commons, en su orden. */
export function deCommons(datos: unknown, tipo: TipoLibre): MedioLibreServidor[] {
  const r = z.object({ query: z.object({ pages: z.array(z.unknown()) }) }).safeParse(datos);
  if (!r.success) return [];
  const paginas = r.data.query.pages.flatMap((x) => { const p = PaginaCm.safeParse(x); return p.success ? [p.data] : []; });
  return paginas.sort((a, b) => a.index - b.index).flatMap((p): MedioLibreServidor[] => {
    const i = p.imageinfo[0]!;
    const dato = (k: string) => { const v = Valor.safeParse(i.extmetadata[k]); return v.success ? v.data : ""; };
    const lic = licenciaCommons(dato("LicenseShortName"));
    // «Restrictions»: marca registrada, retrato de alguien… Libre de derechos de autor no es libre de todo.
    if (!lic || dato("Restrictions") || i.size > MAX_BYTES_LIBRE || !esHttps(i.url) || !esHttps(i.descriptionurl)) return [];
    if (tipo === "imagen" ? !/^image\/(jpeg|png|webp)$/.test(i.mime) : !/^(audio\/(?!midi|mid)|application\/ogg)/.test(i.mime)) return [];
    const titulo = textoPlano(p.title.replace(/^File:/, "").replace(/\.\w{2,5}$/, "").replaceAll("_", " "));
    // Miles de audios de Commons son una persona pronunciando una palabra.
    if (tipo === "audio" && (/^LL-Q\d/.test(titulo) || /pronunciation|spoken|lingua libre/i.test(`${titulo} ${dato("Categories")}`))) return [];
    if (DELICADO.test(`${titulo} ${dato("Categories")}`)) return [];
    return [{
      id: `cm-${p.pageid}`, tipo, titulo: corto(titulo, 90), autor: corto(textoPlano(dato("Artist")), 80) || null, pagina: i.descriptionurl, ...lic,
      fuente: "Wikimedia Commons", ancho: i.width || null, alto: i.height || null, segundos: i.duration ?? null, archivo: tipo === "imagen" ? (reducida(i.thumburl, i.width) ?? i.url) : enMp3(i.url, i.mime),
      miniatura: tipo === "imagen" ? (i.thumburl ?? null) : null, ...(DE_ARCHIVO.test(dato("Categories")) && { deArchivo: true }),
    }];
  });
}

/** Junta varias fuentes alternándolas, sin repetir la misma obra. */
export function mezclar(...listas: MedioLibreServidor[][]): MedioLibreServidor[] {
  const vistas = new Set<string>();
  const todos: MedioLibreServidor[] = [];
  for (let i = 0; i < Math.max(0, ...listas.map((l) => l.length)); i++) {
    for (const l of listas) {
      const m = l[i];
      if (!m || vistas.has(m.id) || vistas.has(m.pagina)) continue;
      vistas.add(m.id).add(m.pagina);
      todos.push(m);
    }
  }
  return todos;
}

/** Una canción dura al menos medio minuto y un efecto, hasta quince segundos. Sin dato, no se descarta. */
export function sirveComo(m: MedioLibre, uso: UsoAudio | undefined): boolean {
  if (!uso || m.segundos === null) return true;
  return uso === "musica" ? m.segundos >= 30 && m.segundos <= 900 : m.segundos <= 15;
}

const CUADRO: Record<Formato, [number, number]> = { "9:16": [1080, 1920], "16:9": [1920, 1080], "1:1": [1080, 1080] };
/** Cuánto hay que estirar la foto para llenar el cuadro del video (1 = justa). */
export function estirar(m: Pick<MedioLibre, "ancho" | "alto">, formato: Formato): number {
  const [w, h] = CUADRO[formato];
  return m.ancho && m.alto ? Math.max(w / m.ancho, h / m.alto) : Infinity;
}
/** Más que esto se nota borrosa. */
export const MAX_ESTIRAR = 1.35;
/** Lo que no es una foto de algo: planos, logos, carteles, páginas escaneadas. */
const NO_ES_FOTO = /\b(logo|icon|maps?|diagram|chart|graph|plan|blueprint|coat of arms|flag|stamp|poster|sticker|clip ?art|illustration|drawing|engraving|painting|scan|page|menu|book|screenshot|sign(?:age)?|plaque|mapa|plano|dibujo|cartel|lithograph|etching|aquatint|watercolou?r|sketch|wellcome|nara|postcard)\b/i;

/** El título nombra algo de lo buscado: «Lighthouses at dusk» para «lighthouse ocean». */
function habla(titulo: string, buscado: string): boolean {
  const raices = (t: string) => (t.toLowerCase().match(/\p{L}{3,}/gu) ?? []).map((p) => p.slice(0, 5));
  const en = new Set(raices(titulo));
  return raices(buscado).some((p) => en.has(p));
}

/**
 * La mejor foto para una escena sin que nadie la mire: nítida, sin usar y con un título que hable de lo buscado (una descripción
 * larga nombra de paso cualquier cosa). La forma pesa mucho: al recortar una acostada para un video vertical se pierde lo principal.
 */
export function elegirFoto<T extends MedioLibre>(lista: T[], formato: Formato, usadas: ReadonlySet<string>, buscado: string): T | null {
  const [w, h] = CUADRO[formato];
  const puestos = lista.flatMap((m, i) => {
    if (m.tipo !== "imagen" || m.deArchivo || usadas.has(m.id) || NO_ES_FOTO.test(m.titulo) || !habla(m.titulo, buscado) || estirar(m, formato) > MAX_ESTIRAR) return [];
    const forma = Math.abs(Math.log(m.ancho! / m.alto! / (w / h)));
    return [{ m, puntos: i + forma * 15 }];
  });
  return puestos.sort((a, b) => a.puntos - b.puntos)[0]?.m ?? null;
}

/** De más precisa a más general: «lighthouse maritime safety» → «lighthouse maritime» → «lighthouse». */
export function consultas(texto: string): string[] {
  const palabras = texto.replace(/[^\p{L}\p{N}\s'-]+/gu, " ").split(/\s+/).filter(Boolean).slice(0, 5);
  return palabras.map((_, i) => palabras.slice(0, palabras.length - i).join(" ")).filter((q) => q.length >= 3);
}

/** El crédito que pide CC BY: obra, autor, licencia, que se adaptó y dónde está. null si no pide ninguno. */
export function creditoLibre(m: MedioLibre): string | null {
  if (m.licencia !== "by") return null;
  return `${m.titulo ? `«${m.titulo}»` : "Obra sin título"}, de ${m.autor ?? "autor sin nombre"}, ${m.licenciaNombre} (${m.licenciaUrl}), adaptada. ${m.pagina}`;
}
/** Para `Asset.licencia`. Sin el título: un «?» o un «nc» en él confundiría a `usoComercial`. */
export const licenciaLibre = (m: MedioLibre) => `${m.licenciaNombre} (${m.fuente})`;

/** Lo que viaja a la pantalla: sin las direcciones de los archivos. */
export function vistaLibre({ archivo: _a, miniatura: _m, ...m }: MedioLibreServidor): MedioLibre {
  return m;
}
