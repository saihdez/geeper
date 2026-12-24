/**
 * «Partir de una web que te gusta»: lo que capturó el replicador de Craft Anything (craft-replicador.ts)
 * convertido en una web de Geeper. Sale de dos formas a la vez:
 *
 * - **Réplica para el editor a mano**: el mismo orden de bloques, sus fondos, espacios, tamaños de letra,
 *   columnas, tarjetas y botones, en HTML y CSS que la persona sigue cambiando en el editor visual.
 * - **Web guiada**: estilo (claro, oscuro o cálido), color principal y secciones del catálogo que se
 *   parecen a las de la original, por si vuelve al modo paso a paso.
 *
 * Textos y fotos: sólo se copian si la persona dice que la web es suya. Si no, quedan los datos de su
 * negocio y textos «Escribe aquí…», que la revisión pide cambiar antes de publicar; las fotos siempre
 * quedan de ejemplo y los enlaces nunca llevan a la original. Puro: se prueba sin disco ni navegador.
 */
import { unzlibSync } from "fflate";
import { z } from "zod";
import { esc } from "../invitaciones/compilar";
import { CATALOGO } from "./catalogo";
import { contactoDe } from "./contacto";
import type { IdObjetivo, IdTema, NegocioWeb, Seccion } from "./esquema";
import { FOTO_RELLENO } from "./plantillas";
import { seccionNueva, textoBoton } from "./textos";

// ── La captura (capture.json), sólo lo que se usa y tolerante a cambios de Craft Anything ─────────

const num = z.number().catch(0);
const Caja = z.object({ x: num, y: num, w: num, h: num }).catch({ x: 0, y: 0, w: 0, h: 0 });
const Contado = z.array(z.object({ value: z.string(), count: num }).catch({ value: "", count: 0 })).catch([]);

export const NodoCaptura = z.object({
  tag: z.string().catch(""),
  depth: num,
  box: Caja,
  text: z.string().optional().catch(undefined),
  href: z.string().optional().catch(undefined),
  background: z.string().optional().catch(undefined),
  color: z.string().optional().catch(undefined),
  font: z.string().optional().catch(undefined),
  display: z.string().optional().catch(undefined),
  id: z.string().optional().catch(undefined),
  role: z.string().optional().catch(undefined),
});
export type NodoCaptura = z.infer<typeof NodoCaptura>;

const Bloque = z.object({
  tag: z.string().catch("section"),
  y: num,
  h: num,
  w: num,
  pad: z.array(num).catch([]),
  per_row: num,
  background: z.string().optional().catch(undefined),
  heading: z.string().optional().catch(undefined),
});

export const Captura = z.object({
  title: z.string().catch(""),
  url: z.string().catch(""),
  text: z.string().catch(""),
  design: z.object({
    backgrounds: Contado,
    text_colors: Contado,
    fonts: Contado,
    radii: Contado,
    shadows: Contado,
    max_widths: Contado,
  }).partial().catch({}),
  layouts: z.array(z.object({ width: num, page_w: num, blocks: z.array(Bloque).catch([]) })).catch([]),
  outline: z.array(NodoCaptura.catch({ tag: "", depth: 0, box: { x: 0, y: 0, w: 0, h: 0 } })).catch([]),
});
export type Captura = z.infer<typeof Captura>;

// ── Colores ─────────────────────────────────────────────────────────────────────────────────────

const HEX = /^#[0-9a-f]{6}$/i;
const rgb = (h: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
const aHex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;

/** Luminancia relativa 0..1 (WCAG). */
export function luz(h: string): number {
  const [r, g, b] = rgb(h).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Saturación 0..1 (HSL): los grises no sirven de color principal. */
export function saturacion(h: string): number {
  const [r, g, b] = rgb(h).map((v) => v / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  return max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
}

const distancia = (a: string, b: string) => {
  const [x, y] = [rgb(a), rgb(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
};

function reconstruirPixeles(crudo: Uint8Array, ancho: number, alto: number, canales: number) {
  const fila = ancho * canales;
  const px = new Uint8Array(alto * fila);
  for (let y = 0; y < alto; y++) {
    const filtro = crudo[y * (fila + 1)]!;
    const ent = crudo.subarray(y * (fila + 1) + 1, (y + 1) * (fila + 1));
    for (let x = 0; x < fila; x++) {
      const a = x >= canales ? px[y * fila + x - canales]! : 0;
      const b = y > 0 ? px[(y - 1) * fila + x]! : 0;
      const c = x >= canales && y > 0 ? px[(y - 1) * fila + x - canales]! : 0;
      const v = ent[x]!;
      let pred = 0;
      if (filtro === 1) pred = a;
      else if (filtro === 2) pred = b;
      else if (filtro === 3) pred = (a + b) >> 1;
      else if (filtro === 4) {
        const q = a + b - c;
        const [pa, pb, pc] = [Math.abs(q - a), Math.abs(q - b), Math.abs(q - c)];
        pred = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      px[y * fila + x] = (v + pred) & 255;
    }
  }
  return { fila, px };
}

/**
 * El color de fondo de la página: el más repetido en una rejilla de puntos de la foto de la captura (PNG de
 * 8 bits, RGB o RGBA, sin entrelazar, que es lo que da Chrome). null si la foto no se puede leer.
 */
export function fondoDeFoto(png: Uint8Array): string | null {
  try {
    const dv = new DataView(png.buffer, png.byteOffset, png.byteLength);
    if (dv.getUint32(0) !== 0x89504e47) return null;
    let p = 8;
    let ancho = 0;
    let alto = 0;
    let canales = 0;
    const idat: Uint8Array[] = [];
    while (p < png.length) {
      const largo = dv.getUint32(p);
      const tipo = String.fromCharCode(...png.subarray(p + 4, p + 8));
      const datos = png.subarray(p + 8, p + 8 + largo);
      if (tipo === "IHDR") {
        ancho = dv.getUint32(p + 8);
        alto = dv.getUint32(p + 12);
        const [prof, color, , , entrelazado] = [datos[8], datos[9], datos[10], datos[11], datos[12]];
        if (prof !== 8 || entrelazado !== 0 || (color !== 2 && color !== 6)) return null;
        canales = color === 6 ? 4 : 3;
      } else if (tipo === "IDAT") idat.push(datos);
      else if (tipo === "IEND") break;
      p += 12 + largo;
    }
    if (!ancho || !canales) return null;
    const todo = new Uint8Array(idat.reduce((s, d) => s + d.length, 0));
    let o = 0;
    for (const d of idat) { todo.set(d, o); o += d.length; }
    const crudo = unzlibSync(todo);
    const { fila, px } = reconstruirPixeles(crudo, ancho, alto, canales);
    const cuenta = new Map<string, number>();
    const paso = Math.max(4, Math.floor(Math.min(ancho, alto) / 60));
    for (let y = 0; y < alto; y += paso) {
      for (let x = 0; x < ancho; x += paso) {
        const i = y * fila + x * canales;
        const h = aHex(px[i]!, px[i + 1]!, px[i + 2]!);
        cuenta.set(h, (cuenta.get(h) ?? 0) + 1);
      }
    }
    return [...cuenta].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  } catch {
    return null;
  }
}

// ── Letras ──────────────────────────────────────────────────────────────────────────────────────

const SERIF = /georgia|times|(?<!sans-)serif|garamond|lora|merriweather|playfair|baskerville|cormorant|crimson|caslon|didot|bodoni|libre|fraunces|domine/i;
const ALTA = /bebas|anton|oswald|league gothic|impact|condensed|archivo black|druk/i;

/** La familia de Geeper más parecida a una de la original (por nombre o por su tipo de letra). */
export function familiaParecida(original: string | undefined, disponibles: readonly string[], titulo: boolean): string {
  const limpio = (original ?? "").split(",")[0]!.replace(/["']/g, "").trim();
  const igual = disponibles.find((f) => f.toLowerCase() === limpio.toLowerCase());
  if (igual) return igual;
  const hay = (f: string, otra: string) => (disponibles.includes(f) ? f : otra);
  if (ALTA.test(limpio)) return hay(titulo ? "Bebas Neue" : "Oswald", "Inter");
  if (SERIF.test(limpio)) return hay(titulo ? "Playfair Display" : "Merriweather", "Inter");
  if (/grotesk|mono|code/i.test(limpio)) return hay("Space Grotesk", "Inter");
  if (/poppins|outfit|nunito|rubik|montserrat|raleway/i.test(limpio)) return hay("Poppins", "Inter");
  return hay("Inter", disponibles[0] ?? "Inter");
}

// ── Lo que se lee de la captura ─────────────────────────────────────────────────────────────────

export interface Analisis {
  titulo: string;
  fondo: string;
  tinta: string;
  acento: string | null;
  tema: IdTema;
  letras: { titulos: string; texto: string };
  radio: string | null;
  sombra: string | null;
  anchoContenido: number | null;
}

const px = (v: string | undefined) => {
  const n = parseFloat(v ?? "");
  return Number.isFinite(n) ? n : null;
};
const hexes = (l: { value: string; count: number }[] | undefined) => (l ?? []).filter((c) => HEX.test(c.value)).map((c) => c.value.toLowerCase());

/** Título limpio de la página: «Inicio | La Espiga — Panadería» → «La Espiga». */
export function tituloLimpio(t: string): string {
  const partes = t.split(/\s[|–—·-]\s|\s:\s/).map((s) => s.trim()).filter(Boolean);
  const sinInicio = partes.filter((s) => !/^(inicio|home|bienvenid[oa]s?|welcome|p[aá]gina principal)$/i.test(s));
  return (sinInicio[0] ?? partes[0] ?? "").slice(0, 80);
}

function acentoDe(c: Captura, fondo: string, fondos: string[], tintas: string[]) {
  // Color principal: el del botón más repetido; si no hay, el fondo o la letra más viva.
  const botones = c.outline.filter((n) => (n.tag === "a" || n.tag === "button") && n.background && HEX.test(n.background)).map((n) => n.background!.toLowerCase());
  const vivos = (l: string[]) => l.filter((h) => saturacion(h) > 0.35 && distancia(h, fondo) > 60 && luz(h) > 0.03 && luz(h) < 0.85);
  const acento = vivos(botones)[0] ?? vivos(fondos)[0] ?? vivos(tintas.filter((t) => t !== "#0000ee"))[0] ?? null;
  return acento;
}

export function analizar(c: Captura, o: { fondo?: string | null; familias: readonly string[] }): Analisis {
  const fondos = hexes(c.design.backgrounds);
  const tintas = hexes(c.design.text_colors);
  const fondo = (o.fondo && HEX.test(o.fondo) ? o.fondo : fondos[0]) ?? "#ffffff";
  const tinta = tintas.find((t) => Math.abs(luz(t) - luz(fondo)) > 0.35) ?? (luz(fondo) > 0.4 ? "#111418" : "#f2f4f8");
  const acento = acentoDe(c, fondo, fondos, tintas);
  const [r, , b] = rgb(fondo);
  const familias = (c.design.fonts ?? []).map((f) => f.value);
  const serif = SERIF.test(familias.join(" "));
  const tema: IdTema = luz(fondo) < 0.2 ? "nocturno" : (r - b > 8 && luz(fondo) < 0.97) || serif ? "calido" : "limpio";
  const radio = (c.design.radii ?? []).find(x => /^\d+(?:\.\d+)?px$/.test(x.value) && parseFloat(x.value) > 0 && parseFloat(x.value) < 60)?.value ?? null;
  const sombra = c.design.shadows?.find(x => /^[rgba()px\d.,\s-]+$/.test(x.value))?.value ?? null;
  const anchos = (c.design.max_widths ?? []).map((m) => px(m.value)).filter((n): n is number => !!n && n >= 600 && n <= 2000);
  return {
    titulo: tituloLimpio(c.title),
    fondo,
    tinta,
    acento,
    tema,
    letras: { texto: familiaParecida(familias.find(f => !/mono|code/i.test(f)) ?? familias[0], o.familias, false), titulos: familiaParecida(familias[1] ?? familias[0], o.familias, true) },
    radio,
    sombra,
    anchoContenido: anchos[0] ?? null,
  };
}

// ── Bloques: cada franja de la página con sus piezas ───────────────────────────────────────────

const HOJAS = new Set(["h1", "h2", "h3", "h4", "h5", "h6", "p", "a", "button", "img", "li", "blockquote", "figcaption", "label", "strong", "span", "summary", "small", "time", "svg", "picture", "video"]);
const MARCOS = new Set(["header", "footer", "section", "nav", "aside", "article", "main", "form", "div"]);

export interface Franja {
  tag: string;
  y: number;
  h: number;
  pad: number[];
  movil?: number[];
  porFila: number;
  fondo?: string;
  hojas: NodoCaptura[];
}

type Medida = Omit<Franja, "hojas" | "movil">;

/** Las partes de main sin sección propia (por ejemplo, una portada suelta). */
function huecosDeMain(main: z.infer<typeof Bloque>, interiores: z.infer<typeof Bloque>[]): Medida[] {
  const huecos: Medida[] = [];
  let inicio = main.y;
  const fin = main.y + main.h;
  const hueco = (hasta: number) => {
    if (hasta > inicio) huecos.push({ tag: "main", y: inicio, h: hasta - inicio, pad: [], porFila: 1, fondo: main.background });
  };
  for (const seccion of interiores.filter(b => b.y >= main.y && b.y < fin).sort((a,b) => a.y - b.y)) {
    hueco(seccion.y);
    inicio = Math.max(inicio, seccion.y + seccion.h);
  }
  hueco(fin);
  return huecos;
}

/** Un landmark ancho que Craft no midió como bloque (suele pasar con el pie). */
function marcoSinMedir(n: NodoCaptura, ancho: number, medidas: Medida[]): boolean {
  if (!MARCOS.has(n.tag) || n.tag === "div" || n.box.w < ancho * 0.85 || n.box.h < 8) return false;
  const pisa = medidas.some((m) => n.box.y < m.y + m.h - 4 && n.box.y + n.box.h > m.y + 4);
  return !pisa || (n.tag === "header" && n.depth <= 2 && !medidas.some(m => m.tag === "header"));
}

function medidasDe(c: Captura) {
  const ancho = c.layouts[0]?.page_w || Math.max(0, ...c.outline.map((n) => n.box.w));
  const bloques = c.layouts[0]?.blocks ?? [];
  const interiores = bloques.filter(b => /^(section|article)$/.test(b.tag) && b.w >= ancho * .55);
  const dividida = interiores.length > 0 && bloques.some(b => b.tag === "main");
  const medidas: Medida[] = bloques.filter(b => !dividida || (b.tag !== "main" && (!b.w || b.w >= ancho * .55)))
    .map((b) => ({ tag: b.tag, y: b.y, h: b.h, pad: b.pad, porFila: Math.max(1, b.per_row), fondo: b.background }));
  if (dividida) medidas.push(...bloques.filter(b => b.tag === "main").flatMap(main => huecosDeMain(main, interiores)));
  for (const n of c.outline) {
    if (marcoSinMedir(n, ancho, medidas)) medidas.push({ tag: n.tag, y: n.box.y, h: n.box.h, pad: [], porFila: 1, fondo: n.background });
  }
  // Un artículo o encabezado interior forma parte de su sección. Un menú flotante
  // puede aparecer a mitad de página porque Craft mide después de desplazarse.
  const flotante = (m: Medida) => m.tag === "header" && c.outline.some(n => n.tag === "header" && n.depth <= 2 && n.box.w >= ancho * .85 && n.box.h === m.h);
  const dentroDe = (m: Medida, s: { y: number; h: number }) => s.y <= m.y && s.h > m.h && s.y + s.h >= m.y + m.h;
  const grupos = medidas.filter(m => !interiores.some(s => dentroDe(m, s)) || flotante(m));
  const orden = (m: Medida) => m.tag === "header" ? -1 : m.y;
  return grupos.sort((a,b) => orden(a) - orden(b) || b.h - a.h);
}

/** Avisos de cookies, por el texto del marco o de lo primero que trae dentro. */
const pideConsentimiento = (h: NodoCaptura, siguiente: NodoCaptura | undefined) =>
  /^(section|aside|div)$/.test(h.tag) && h.box.h < 520 && /cookies?|consentimiento/i.test(h.id || h.text || siguiente?.text || "");

/** Lo que flota sobre la página y no es parte de ella: diálogos, cookies, menús laterales y botones de sonido. */
const esCapa = (h: NodoCaptura, siguiente: NodoCaptura | undefined) =>
  h.role === "dialog" || h.role === "alertdialog" || pideConsentimiento(h, siguiente) ||
  (h.tag === "nav" && h.box.w < 90 && h.box.h > 200) ||
  (h.role === "group" && /activar sonido|enable sound/i.test(h.text ?? ""));

function franjaDelMarco(h: NodoCaptura, lista: Franja[], ancho: number): Franja | undefined {
  return lista.find(m => m.tag === h.tag && Math.abs(m.y - h.box.y) < 5 && Math.abs(m.h - h.box.h) < 6)
    ?? (h.tag === "header" && h.depth <= 2 && h.box.w >= ancho * .85 ? lista.find(m => m.tag === "header") : undefined);
}

function esPieza(h: NodoCaptura, ancho: number): boolean {
  if (!HOJAS.has(h.tag) || !h.box.w || !h.box.h || (!h.text?.trim() && !/^(img|picture|video)$/.test(h.tag))) return false;
  if (/^(saltar al contenido|skip to (main )?content)$/i.test(h.text?.trim() ?? "")) return false;
  return h.tag !== "img" || (h.box.w <= ancho * 1.01 && h.box.w >= 24);
}

/** Un enlace dentro de un párrafo ya va en su texto, y una foto en su picture: no se repiten. */
function yaIncluida(h: NodoCaptura, o: NodoCaptura): boolean {
  const dentro = o.box.x <= h.box.x && o.box.x + o.box.w >= h.box.x + h.box.w && o.box.y <= h.box.y && o.box.y + o.box.h >= h.box.y + h.box.h;
  return dentro && ((!!o.text && !!h.text && o.text.includes(h.text)) || (o.tag === "picture" && h.tag === "img"));
}

/** Las franjas medidas, todavía sin piezas, con el espaciado que tienen en el teléfono. */
function franjasVacias(c: Captura): Franja[] {
  const medidas = medidasDe(c);
  const movil = c.layouts.find(l => l.width > 0 && l.width <= 600);
  return medidas.map((m, i) => {
    const orden = medidas.slice(0, i).filter(b => b.tag === m.tag).length;
    return { ...m, hojas: [], movil: movil?.blocks.filter(b => b.tag === m.tag && b.w >= movil.page_w * .55)[orden]?.pad };
  });
}

/** Las franjas de la página (las que midió Craft Anything más encabezado y pie si faltan), con sus piezas. */
export function franjas(c: Captura): Franja[] {
  const out = franjasVacias(c);
  const ancho = c.layouts[0]?.page_w || 1440;
  const padres: { nodo: NodoCaptura; franja?: Franja }[] = [];
  let omitir = Infinity;
  for (const [i, h] of c.outline.entries()) {
    if (h.depth > omitir) continue;
    omitir = Infinity;
    while (padres.length && padres.at(-1)!.nodo.depth >= h.depth) padres.pop();
    if (MARCOS.has(h.tag)) {
      if (esCapa(h, c.outline[i + 1])) omitir = h.depth;
      else padres.push({ nodo: h, franja: franjaDelMarco(h, out, ancho) });
      continue;
    }
    if (!esPieza(h, ancho)) continue;
    const centro = h.box.y + h.box.h / 2;
    const f = padres.findLast(p => p.franja)?.franja ?? out.find((m) => centro >= m.y && centro < m.y + m.h);
    if (f && !f.hojas.some((o) => yaIncluida(h, o))) f.hojas.push(h);
  }
  return out.filter((f) => f.hojas.length > 0);
}

// ── Textos: los de la original (si es suya) o los del negocio ───────────────────────────────────

export interface Opciones {
  /** La web es de la persona: se pueden copiar sus textos. */
  propia: boolean;
  negocio: NegocioWeb;
  objetivo: IdObjetivo;
  familias: readonly string[];
  /** Color de fondo leído de la foto (fondoDeFoto). */
  fondo?: string | null;
}

const ENLACES = ["Inicio", "Servicios", "Nosotros", "Preguntas", "Contacto", "Galería", "Blog", "Precios"];
const corta = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);

function textoDe(n: NodoCaptura, o: Opciones, ctx: { primerH1: boolean; primerP: boolean; enlace: number }): string {
  const original = (n.text ?? "").replace(/\s+/g, " ").trim();
  if (o.propia) return corta(original, 600);
  const tag = n.tag;
  if (tag === "h1") return ctx.primerH1 ? o.negocio.nombre : "Escribe aquí un título";
  if (/^h[2-6]$/.test(tag)) return original.length <= 24 && tag !== "h2" ? "Escribe aquí" : "Escribe aquí un título";
  if (tag === "a" || tag === "button") return ENLACES[ctx.enlace % ENLACES.length]!;
  if (ctx.primerP && o.negocio.descripcion) return o.negocio.descripcion;
  return original.length > 90 ? "Escribe aquí un texto que cuente esto con tus palabras." : "Escribe aquí un texto corto.";
}

// ── La réplica para el editor a mano ────────────────────────────────────────────────────────────

const fuenteDe = (n: NodoCaptura) => {
  const m = /([\d.]+)px\s+(\d{3})/.exec(n.font ?? "");
  return m ? { tam: Math.round(parseFloat(m[1]!)), peso: Number(m[2]) } : { tam: 16, peso: 400 };
};
/** Tamaño que se achica en el teléfono: el de la original en pantalla grande. */
const tamFluido = (tam: number) => (tam >= 24 ? `clamp(${Math.max(20, Math.round(tam * 0.55))}px, ${(tam / 14.4).toFixed(2)}vw, ${tam}px)` : `${tam}px`);
const color = (h: string | undefined) => (h && /^#[a-f0-9]{6}(?:[a-f0-9]{2})?$/i.test(h) ? h : undefined);

export interface Replica { html: string; css: string; analisis: Analisis }

type Pieza = (n: NodoCaptura, enColumna: boolean) => string;

/** Separa sólo donde hay aire entre cajas. Así un título de ancho completo
 * no convierte las dos columnas de abajo en una, ni cada sangría en otra. */
function agrupar(hojas: NodoCaptura[], eje: "x" | "y") {
  const grupos: { inicio: number; fin: number; nodos: NodoCaptura[] }[] = [];
  for (const n of [...hojas].sort((a,b) => a.box[eje] - b.box[eje])) {
    const inicio = n.box[eje];
    const fin = inicio + n.box[eje === "x" ? "w" : "h"];
    const previo = grupos.at(-1);
    if (previo && inicio < previo.fin + (eje === "y" ? 14 : -2)) {
      previo.fin = Math.max(previo.fin, fin);
      previo.nodos.push(n);
    } else grupos.push({ inicio, fin, nodos: [n] });
  }
  return grupos;
}

function filasMedidas(fr: Franja, pieza: Pieza, ancho: number) {
  const margen = fr.pad[3] ?? fr.pad[1] ?? 24;
  const anchoUtil = Math.max(1, ancho - margen - (fr.pad[1] ?? 24));
  const porcentaje = (n: number) => Math.max(0, Math.min(100, n * 100 / anchoUtil)).toFixed(2) + "%";
  const espacio = (n: number) => `clamp(0px,${(Math.max(0,n) * 100 / ancho).toFixed(2)}vw,${Math.max(0,n)}px)`;
  let previo = fr.y + (fr.pad[0] ?? 0);
  const filas = agrupar(fr.hojas, "y").map(fila => {
    const salto = espacio(Math.min(240, fila.inicio - previo));
    previo = fila.fin;
    const columnas = agrupar(fila.nodos, "x");
    let derecha = margen;
    const contenido = columnas.map(col => {
      const sangria = porcentaje(col.inicio - derecha);
      derecha = col.fin;
      const anchoCol = Math.max(1, col.fin - col.inicio);
      let fondo = fila.inicio;
      const piezas = col.nodos.sort((a,b) => a.box.y - b.box.y).map(n => {
        const arriba = espacio(n.box.y - fondo);
        fondo = n.box.y + n.box.h;
        const limite = Math.ceil(100 * n.box.w / anchoCol);
        const centrado = n.tag === "h1" && n.box.w > anchoUtil * .9 && col.nodos.some(o => o !== n && o.box.y < n.box.y + n.box.h);
        return `<div class="r-pieza" style="${centrado ? "text-align:center;" : ""}margin-top:${arriba};max-width:${limite}%">${pieza(n,true)}</div>`;
      });
      const orden = Math.round(col.nodos[0]!.box.y - fila.inicio);
      return `<div class="r-col" style="--orden:${orden};margin-left:${sangria};width:${porcentaje(anchoCol)}">${piezas.join("")}</div>`;
    });
    return `<div class="r-linea" style="padding-top:${salto}">${contenido.join("")}</div>`;
  });
  return `<div class="r-filas">${filas.join("")}</div>`;
}

function encabezado(hojas: NodoCaptura[], pieza: Pieza, fr: Franja, a: Analisis, o: Opciones): string {
  // Marca a la izquierda, enlaces a la derecha, como casi todos los encabezados.
  const marca = hojas.find(n => n.tag === "img" && n.box.x < 400) ?? hojas.find((n) => n.tag !== "a" || n.box.x < 400);
  const resto = hojas.filter((n) => n !== marca);
  // El color de la marca: el suyo o, si no se sabe, el que contraste con el fondo de la franja.
  const fondoFranja = fr.fondo && HEX.test(fr.fondo) ? fr.fondo : a.fondo;
  const tintaMarca = (marca?.tag === "img" ? undefined : color(marca?.color)) ?? (luz(fondoFranja) > 0.4 ? "#111418" : "#ffffff");
  const nombre = `<strong style="font-size:${Math.max(18, marca && marca.tag !== "img" ? fuenteDe(marca).tam : 20)}px;color:${tintaMarca}">${esc(o.propia && marca && marca.tag !== "img" ? (marca.text ?? "").trim() : o.negocio.nombre)}</strong>`;
  const menu = resto.length ? `<details class="r-menu"><summary>${o.negocio.idioma === "en" ? "Menu" : "Menú"}</summary></details>` : "";
  return `<div class="r-fila" style="--fondo-menu:${fondoFranja}">${nombre}${menu}<nav class="r-enlaces">${resto.map((n) => pieza(n, false)).join("")}</nav></div>`;
}

function columnas(hojas: NodoCaptura[], pieza: Pieza, css: string[]): string {
  // Lo de todo el ancho va arriba; lo angosto, en columnas por su posición.
  const anchoFranja = Math.max(...hojas.map((n) => n.box.x + n.box.w)) - Math.min(...hojas.map((n) => n.box.x));
  const anchas = hojas.filter((n) => n.box.w >= anchoFranja * 0.6);
  const angostas = hojas.filter((n) => n.box.w < anchoFranja * 0.6);
  const cols: NodoCaptura[][] = [];
  for (const n of angostas.sort((x, y) => x.box.x - y.box.x || x.box.y - y.box.y)) {
    const col = cols.find((k) => Math.abs(k[0]!.box.x - n.box.x) < 40);
    if (col) col.push(n);
    else cols.push([n]);
  }
  const tarjeta = css.some((r) => r.startsWith(".r-tarjeta")) ? "r-tarjeta" : "";
  const arriba2 = anchas.filter((n) => n.box.y <= Math.min(...angostas.map((k) => k.box.y), Infinity));
  const abajo2 = anchas.filter((n) => !arriba2.includes(n));
  return `${arriba2.map((n) => pieza(n, false)).join("")}<div class="r-columnas">${cols
    .map((k) => `<div${tarjeta ? ` class="${tarjeta}"` : ""}>${k.sort((x, y) => x.box.y - y.box.y).map((n) => pieza(n, true)).join("")}</div>`)
    .join("")}</div>${abajo2.map((n) => pieza(n, false)).join("")}`;
}

function textoConFotos(hojas: NodoCaptura[], pieza: Pieza, c: Captura): string {
  // ¿Texto a un lado y foto al otro? Dos columnas; si no, uno debajo de otro.
  const fotos = hojas.filter((n) => n.tag === "img" || n.tag === "picture" || n.tag === "video");
  const textos = hojas.filter((n) => !fotos.includes(n));
  const lado = fotos.length === 1 && textos.length && (fotos[0]!.box.x > Math.max(...textos.map((n) => n.box.x)) + 100 || fotos[0]!.box.x + fotos[0]!.box.w < Math.min(...textos.map((n) => n.box.x)) - 40);
  if (lado) {
    const izquierda = fotos[0]!.box.x < textos[0]!.box.x;
    const t = `<div>${textos.map((n) => pieza(n, false)).join("")}</div>`;
    const ft = `<div>${pieza(fotos[0]!, true)}</div>`;
    return `<div class="r-columnas" style="align-items:center">${izquierda ? ft + t : t + ft}</div>`;
  } else {
    const centrado = hojas.filter((n) => /^h[1-3]$/.test(n.tag)).some((n) => Math.abs(n.box.x + n.box.w / 2 - (c.layouts[0]?.page_w ?? 1440) / 2) < 40 && n.box.w < (c.layouts[0]?.page_w ?? 1440) * 0.8);
    return `<div${centrado ? ' style="text-align:center"' : ""}>${hojas.map((n) => pieza(n, false)).join("")}</div>`;
  }
}

function estilosReplica(c: Captura, lista: Franja[], a: Analisis) {
  const radio = a.radio ?? "8px";
  // Ancho del contenido: el que declara la página o, si no, de la pieza más a la izquierda a la más a la derecha.
  const anchoPagina = c.layouts[0]?.page_w || 1440;
  const hojasTodas = lista.flatMap((f) => f.hojas).filter((n) => n.box.w > 0 && n.box.w < anchoPagina * 0.98);
  const medido = hojasTodas.length ? Math.max(...hojasTodas.map((n) => n.box.x + n.box.w)) - Math.min(...hojasTodas.map((n) => n.box.x)) : 0;
  const ancho = Math.round(Math.min(a.anchoContenido ?? (medido >= 600 ? medido : 1200), 1440));
  const css: string[] = [
    `body{background:${a.fondo};color:${a.tinta};font-family:"${a.letras.texto}",sans-serif}`,
    `.r-franja h1,.r-franja h2,.r-franja h3,.r-franja h4{font-family:"${a.letras.titulos}",serif;margin:0 0 .6em;line-height:1.15}`,
    `.r-franja p{margin:0 0 1em}`,
    `.r-dentro{max-width:${ancho}px;margin-inline:auto}`,
    ".r-linea{display:flex;align-items:flex-start}.r-col{min-width:0;display:flow-root}.r-pieza{display:flow-root}",
    ".r-filas h1{text-wrap:balance}.r-filas a{overflow-wrap:anywhere}.r-menu{display:none}.r-fila{padding-inline:3%}",
    "@media(max-width:1000px){.r-fila .r-menu{display:block;cursor:pointer}.r-menu:not([open])+.r-enlaces{display:none}.r-fila .r-enlaces{width:100%;padding:16px;background:var(--fondo-menu);border-radius:12px}}",
    ".r-filas :is(h1,h2,h3,h4,p){margin:0;line-height:1.28;overflow-wrap:break-word}.r-filas :is(h1,h2,h3){line-height:1.03;letter-spacing:-.035em}",
    ".r-filas .r-boton{margin:0;max-width:100%;padding:8px 10px}.r-filas a{display:inline-block;max-width:100%}",
    "@media(max-width:760px){.r-linea{display:grid;gap:20px;padding-top:18px!important}.r-col{width:100%!important;margin:0!important;order:var(--orden)}.r-pieza{max-width:100%!important;margin-top:0!important}.r-pieza+.r-pieza{margin-top:12px!important}.r-enlaces{gap:10px 16px}.r-filas h1{text-align:left}.r-franja h1{font-size:clamp(2rem,13vw,3.5rem)!important}}",
    `.r-columnas{display:grid;gap:24px;grid-template-columns:repeat(auto-fit,minmax(min(15rem,100%),1fr));align-items:start}`,
    `.r-fila{min-height:72px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px 24px}`,
    `.r-enlaces{display:flex;flex-wrap:wrap;gap:8px 20px;align-items:center}`,
    `.r-foto{width:100%;height:auto;object-fit:cover;border-radius:${radio};display:block}`,
    `.r-boton{display:inline-block;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:${radio};margin:4px 8px 4px 0}`,
  ];
  const tarjetaFondo = hexes(c.design.backgrounds).find((h) => h !== a.fondo && (c.design.backgrounds ?? []).some((b) => b.value.toLowerCase() === h && b.count >= 2) && Math.abs(luz(h) - luz(a.fondo)) < 0.5);
  if (tarjetaFondo || a.sombra) css.push(`.r-tarjeta{background:${tarjetaFondo && saturacion(tarjetaFondo)<.35 ? tarjetaFondo : a.fondo};border-radius:${radio};padding:24px${a.sombra ? `;box-shadow:${a.sombra}` : ""}}`);

  return css;
}

/** El fondo y los espacios de una franja, también en el teléfono. */
function estilosFranja(fr: Franja, clase: string, siguiente: Franja | undefined): string[] {
  const [arriba = 48, der = 24, abajo = arriba, izq = der] = fr.pad.length ? fr.pad : [fr.tag === "header" || fr.tag === "footer" ? 20 : 56, 24];
  const css = [`.${clase}{${fr.fondo && HEX.test(fr.fondo) ? `background:${fr.fondo};` : ""}padding:${Math.round(arriba)}px clamp(16px,${(Math.max(der, izq) / 14.4).toFixed(2)}vw,${Math.round(Math.max(der, izq))}px) ${Math.round(abajo)}px}`];
  if (fr.movil?.length === 4) css.push(`@media(max-width:760px){.${clase}{padding:${fr.movil.map(v => Math.min(120,Math.max(0,Math.round(v)))+"px").join(" ")}}}`);
  if (fr.tag === "header" && siguiente && fr.y + fr.h > siguiente.y && siguiente.hojas.every(n => n.box.y >= siguiente.y + fr.h)) {
    css.push(`.${clase}{position:absolute;inset:0 0 auto;z-index:2}`);
  }
  return css;
}

export function replica(c: Captura, o: Opciones): Replica {
  const a = analizar(c, { fondo: o.fondo, familias: o.familias });
  const lista = franjas(c);
  const contacto = contactoDe(o.negocio);
  const boton = textoBoton(o.objetivo, !!o.negocio.whatsapp);
  const ctx = { primerH1: true, primerP: true, enlace: 0 };
  const css = estilosReplica(c, lista, a);
  const pieza = (n: NodoCaptura, enColumna: boolean): string => {
    const f = fuenteDe(n);
    const c2 = color(n.color);
    if (n.tag === "img" || n.tag === "picture" || n.tag === "video" || n.tag === "svg") {
      if (n.tag === "svg" && n.box.w < 64) return "";
      const prop = n.box.h > 0 ? (n.box.w / n.box.h).toFixed(3) : "1.5";
      return `<img class="r-foto" src="${FOTO_RELLENO}" alt="" style="aspect-ratio:${prop}${enColumna ? "" : `;max-width:${Math.round(n.box.w)}px`}">`;
    }
    if (n.tag === "a" || n.tag === "button") {
      const t = textoDe(n, o, ctx);
      ctx.enlace++;
      const fondo = color(n.background);
      if (fondo) {
        const texto = o.propia ? t : boton;
        return `<a class="r-boton" href="${esc(contacto?.href ?? "#")}" rel="noopener" style="background:${fondo};color:${c2 ?? "#ffffff"};font-size:${f.tam}px;font-weight:${f.peso}">${esc(texto)}</a>`;
      }
      return `<a href="#" style="color:${c2 ?? "inherit"};text-decoration:none;font-size:${f.tam}px">${esc(t)}</a>`;
    }
    const tag = /^h[1-6]$/.test(n.tag) ? n.tag : "p";
    const t = textoDe(n, o, ctx);
    if (n.tag === "h1") ctx.primerH1 = false;
    if (tag === "p") ctx.primerP = false;
    return `<${tag} style="font-size:${tamFluido(f.tam)};font-weight:${f.peso}${c2 ? `;color:${c2}` : ""}">${esc(t)}</${tag}>`;
  };

  const cuerpoDe = (fr: Franja, i: number): string => {
    const hojas = [...fr.hojas].sort((x, y) => x.box.y - y.box.y || x.box.x - y.box.x);
    if (fr.tag === "header" || fr.tag === "nav" || (i === 0 && fr.h < 140)) return encabezado(hojas, pieza, fr, a, o);
    if (hojas.length > 18 || (fr.tag !== "footer" && c.layouts[0]?.blocks.some(b => b.tag === "main"))) return filasMedidas(fr, pieza, c.layouts[0]?.page_w || 1440);
    if (fr.porFila >= 2 && fr.tag !== "footer") return columnas(hojas, pieza, css);
    return textoConFotos(hojas, pieza, c);
  };

  const html: string[] = [];
  lista.forEach((fr, i) => {
    const clase = `r-b${i}`;
    css.push(...estilosFranja(fr, clase, lista[i + 1]));
    const etiqueta = fr.tag === "header" || fr.tag === "footer" ? fr.tag : "section";
    html.push(`<${etiqueta} class="r-franja ${clase}"><div class="r-dentro">${cuerpoDe(fr, i)}</div></${etiqueta}>`);
  });
  if (!html.length) {
    html.push(`<section class="r-franja r-b0"><div class="r-dentro"><h1>${esc(o.negocio.nombre)}</h1><p>Escribe aquí un texto corto.</p></div></section>`);
    css.push(`.r-b0{padding:80px 24px}`);
  }
  return { html: html.join("\n"), css: css.join("\n"), analisis: a };
}

// ── La web guiada que se le parece ──────────────────────────────────────────────────────────────

const PREGUNTAS = /pregunt|faq|frequently|dudas/i;

const textoSeccion = (n: NodoCaptura | undefined, max: number) => (n?.text ?? "").replace(/\s+/g, " ").trim().slice(0, max);

type OpcionesSeccion = Pick<Opciones, "propia" | "negocio" | "objetivo">;

function seccionConBoton(tipo: "portada" | "llamado", fr: Franja, h: NodoCaptura | undefined, btn: NodoCaptura | undefined, o: OpcionesSeccion): Seccion {
  const s = seccionNueva(tipo, o.negocio, o.objetivo);
  const datos = o.propia ? {
    ...s.datos,
    titulo: textoSeccion(h, 90) || s.datos.titulo,
    texto: textoSeccion(fr.hojas.find((n) => n.tag === "p"), 400) || s.datos.texto,
    boton: textoSeccion(btn, 30) || s.datos.boton,
  } : s.datos;
  if (tipo === "llamado") return { ...s, datos };
  const foto = fr.hojas.some((n) => n.tag === "img" && n.box.w > 300);
  return { ...s, variante: foto ? "lateral" : "centrada", datos };
}

function seccionInterior(fr: Franja, h: NodoCaptura | undefined, titulos: NodoCaptura[], btn: NodoCaptura | undefined, o: OpcionesSeccion): Seccion | null {
  if (PREGUNTAS.test(h?.text ?? "") || fr.hojas.some((n) => n.tag === "summary")) {
    const s = seccionNueva("preguntas", o.negocio, o.objetivo);
    const pares = fr.hojas.filter((n) => n.tag === "summary" || /^h[3-6]$/.test(n.tag)).slice(0, 12);
    return o.propia && pares.length ? { ...s, datos: { titulo: textoSeccion(h, 90) || s.datos.titulo, items: pares.map((p) => ({ titulo: textoSeccion(p, 120), texto: "" })) } } : s;
  }
  if (fr.porFila >= 2 || titulos.length >= 2) {
    const s = seccionNueva("beneficios", o.negocio, o.objetivo);
    const items = titulos.slice(0, 12).map((t) => {
      const sig = fr.hojas.find((n) => n.tag === "p" && n.box.y > t.box.y && Math.abs(n.box.x - t.box.x) < 40);
      return { titulo: textoSeccion(t, 120), texto: textoSeccion(sig, 500) };
    });
    const datos = o.propia && items.length ? { titulo: textoSeccion(h && !titulos.includes(h) ? h : undefined, 90) || s.datos.titulo, items } : s.datos;
    return { ...s, variante: fr.porFila >= 2 ? "tarjetas" : "lista", datos };
  }
  return btn && fr.hojas.length <= 5 ? seccionConBoton("llamado", fr, h, btn, o) : null;
}

/** Secciones del catálogo en el orden de la original. Menú primero y pie al final, siempre. */
export function seccionesParecidas(c: Captura, o: Pick<Opciones, "propia" | "negocio" | "objetivo">): Seccion[] {
  const lista = franjas(c);
  const nueva = (tipo: Seccion["tipo"]) => seccionNueva(tipo, o.negocio, o.objetivo);
  const medio: Seccion[] = [];
  const usado = new Set<string>();
  const agregar = (s: Seccion) => {
    let id = s.tipo as string;
    for (let i = 2; usado.has(id); i++) id = `${s.tipo}-${i}`;
    usado.add(id);
    const { borrador, ...resto } = s;
    // Con los textos de su propia web no queda nada «de partida» que revisar.
    medio.push(o.propia ? { ...resto, id } : { ...resto, id, ...(borrador ? { borrador } : {}) });
  };
  lista.forEach((fr, i) => {
    if (fr.tag === "header" || fr.tag === "nav" || fr.tag === "footer" || (i === 0 && fr.h < 140)) return;
    const h = fr.hojas.find((n) => /^h[1-3]$/.test(n.tag));
    const titulos = fr.hojas.filter((n) => /^h[3-6]$/.test(n.tag));
    const btn = fr.hojas.find((n) => (n.tag === "a" || n.tag === "button") && n.background);
    if (!medio.some((s) => s.tipo === "portada") && (fr.hojas.some((n) => n.tag === "h1") || !medio.length)) {
      agregar(seccionConBoton("portada", fr, h, btn, o));
      return;
    }
    const seccion = seccionInterior(fr, h, titulos, btn, o);
    if (seccion) agregar(seccion);
  });
  if (!medio.some((s) => s.tipo === "portada")) medio.unshift({ ...nueva("portada"), id: "portada" });
  if (!medio.some((s) => s.tipo === "llamado")) agregar(nueva("llamado"));
  return [nueva("menu"), ...medio.slice(0, 18 - 2), nueva("pie")].map((s) => (CATALOGO[s.tipo].variantes.includes(s.variante) ? s : { ...s, variante: CATALOGO[s.tipo].variantes[0]! }));
}
