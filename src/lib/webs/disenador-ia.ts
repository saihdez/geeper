/**
 * «Pídeselo a la IA» en el diseñador de webs: la persona escribe lo que quiere («pon el título más
 * grande», «agrega una sección de preguntas») y la IA local devuelve cambios concretos sobre las piezas de
 * la página. La IA no escribe la página: sólo propone cambios de una lista cerrada y cada uno se revisa aquí
 * (piezas que existen, estilos permitidos, enlaces seguros, fotos del negocio) antes de que el editor lo
 * aplique. Puro: lo usan el servidor y las pruebas; el navegador sólo toma los tipos.
 */
import { guiaDelPedido } from "../marketing/guias";
import { z } from "zod";
import { ESTILOS } from "./catalogo";
import type { Web } from "./esquema";
import { estiloEnUso, TEMAS } from "./esquema";
import { conNombrados } from "./estilos-nombrados";
import { corto, nombrePieza } from "./disenador-ia-nombres";
import { esBrillo, limpiarHtml, permisosDe, sinAdornos, type Permisos } from "./limpieza";
import { FOTO_RELLENO } from "./plantillas";

export const MAX_PEDIDO = 600;
export const MAX_NODOS = 300;
const MAX_HTML_IA = 20_000;
const MAX_TEXTO = 2_000;

/** Una pieza de la página tal como la ve la IA. `id` es el del editor (cid); `padre`, el de su contenedor. */
export const Nodo = z.object({
  id: z.string().regex(/^[\w-]{1,40}$/),
  padre: z.string().max(40).nullable(),
  tipo: z.string().max(40),
  tag: z.string().max(20),
  nombre: z.string().max(60).optional(),
  texto: z.string().max(200).optional(),
  clases: z.string().max(120).optional(),
  src: z.string().max(300).optional(),
  href: z.string().max(300).optional(),
  /** Sólo de la pieza elegida: cómo se ve ahora (tamaño de letra, color, fondo, espacios). */
  actual: z.record(z.string().max(40), z.string().max(120)).optional(),
});
export type Nodo = z.infer<typeof Nodo>;

export const PANTALLAS = ["todas", "computadora", "tableta", "telefono"] as const;
export type Pantalla = (typeof PANTALLAS)[number];

export const PedidoIa = z.object({
  pedido: z.string().trim().min(2, "Escribe qué quieres cambiar.").max(MAX_PEDIDO, "Es muy largo: pídelo en partes más cortas."),
  /** La pieza elegida en el lienzo, si la persona quiere que el pedido sea sobre ella. */
  seleccion: z.string().max(40).nullable().default(null),
  nodos: z.array(Nodo).max(MAX_NODOS),
  /** La pantalla que se está viendo: si pide «en el teléfono», ya se sabe cuál. */
  pantalla: z.enum(PANTALLAS).default("computadora"),
  historial: z.array(z.object({ quien: z.enum(["tu", "ia"]), texto: z.string().max(800) })).max(6).default([]),
});
export type PedidoIa = z.infer<typeof PedidoIa>;

// Lo que devuelve el modelo: plano, con todo opcional y con textos libres donde un modelo chico suele
// equivocarse («oscuro» por «nocturno», «phone» por «telefono»). Un dato raro en un cambio no tira la
// respuesta entera: se revisa cambio por cambio y lo que no sirve se descarta.
const TIPOS_CAMBIO = ["texto", "estilo", "quitar", "mover", "duplicar", "agregar", "reemplazar", "enlace", "imagen", "pagina", "estiloWeb"] as const;
type TipoCambio = (typeof TIPOS_CAMBIO)[number];
const libre = (n: number) => z.string().max(n).optional();
const CambioCrudo = z.object({
  tipo: z.string().max(40),
  id: libre(40),
  texto: libre(MAX_TEXTO),
  estilos: z.array(z.object({ propiedad: z.string().max(60), valor: z.string().max(300) })).optional(),
  pantalla: libre(40),
  destino: libre(40),
  donde: libre(40),
  bloque: libre(80),
  html: libre(MAX_HTML_IA),
  href: libre(300),
  src: libre(300),
  pagina: libre(40),
  tema: libre(40),
  movimiento: libre(40),
});
export const RespuestaIa = z.object({
  respuesta: z.string().max(1000).catch(""),
  cambios: z.array(CambioCrudo).max(40),
});
export type RespuestaIa = z.infer<typeof RespuestaIa>;

type Donde = "antes" | "despues" | "dentro";
/** Un cambio ya revisado, listo para el editor. `descripcion` es lo que ve la persona. */
export type Cambio = { descripcion: string } & (
  | { tipo: "texto"; id: string; texto: string }
  | { tipo: "estilo"; id: string; estilos: Record<string, string>; pantalla: Pantalla }
  | { tipo: "quitar"; id: string }
  | { tipo: "mover"; id: string; destino: string; donde: Donde }
  | { tipo: "duplicar"; id: string }
  | { tipo: "mosaico"; id: string }
  | { tipo: "agregar"; bloque?: string; html?: string; destino?: string; donde: Donde }
  | { tipo: "reemplazar"; id: string; html: string }
  | { tipo: "enlace"; id: string; href: string }
  | { tipo: "imagen"; id: string; src: string }
  | { tipo: "pagina"; pagina: string }
  | { tipo: "estiloWeb"; tema?: (typeof TEMAS)[number]; movimiento?: Web["estilo"]["movimiento"] }
);

/** Lo que la IA puede usar, además de las piezas de la página. */
export interface Recursos {
  bloques: { id: string; nombre: string; categoria: string }[];
  paginas: { id: string; nombre: string; descripcion: string }[];
  /** Direcciones de las fotos del negocio (`/api/webs/<id>/medios/<nombre>`). */
  medios: string[];
  familias: readonly string[];
}

// ---- Estilos permitidos ----

const PROPIEDADES = new Set([
  "color", "background-color", "background-image", "background-size", "background-position",
  "font-size", "font-weight", "font-family", "font-style", "text-align", "text-transform", "text-decoration",
  "line-height", "letter-spacing",
  "padding", "padding-top", "padding-bottom", "padding-left", "padding-right", "padding-block", "padding-inline",
  "margin", "margin-top", "margin-bottom", "margin-left", "margin-right", "margin-block", "margin-inline",
  "border", "border-radius", "border-color", "border-width", "border-style",
  "width", "max-width", "min-width", "height", "min-height", "max-height", "object-fit", "aspect-ratio",
  "gap", "display", "flex-direction", "flex-wrap", "justify-content", "align-items", "grid-template-columns",
  "box-shadow", "opacity", "backdrop-filter",
]);

/** Un valor de CSS sin salidas: ni otra regla, ni código, ni recursos de fuera. */
function valorSeguro(prop: string, valor: string, r: Recursos): string | null {
  const v = valor.trim().replace(/\s*!important\s*$/i, "");
  if (!v || v.length > 160) return null;
  if (/[;{}<>\\]|expression\s*\(|javascript:|@import/i.test(v)) return null;
  const urls = [...v.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)].map((m) => m[1] ?? "");
  if (urls.some((u) => !r.medios.includes(u))) return null;
  if (prop === "font-family") {
    const conocida = /var\(--(titulos|texto)\)/.test(v) || r.familias.some((f) => v.toLowerCase().includes(f.toLowerCase()));
    if (!conocida) return null;
  }
  return v;
}

const HREF_SEGURO = /^(https?:\/\/[^\s"'<>]+|mailto:[^\s"'<>]+|tel:[+\d\s()-]+|#[\w-]*)$/i;

/** Quita lo que ejecuta código o trae cosas de fuera; las fotos que no son del negocio pasan a la de ejemplo. */
export function limpiarHtmlIa(html: string, r: Pick<Recursos, "medios">): string {
  return html
    .replace(/<(script|style|iframe|object|embed|link|meta|base|form)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<\/?(script|style|iframe|object|embed|link|meta|base|form|html|head|body)\b[^>]*>/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/\s+(href|action|formaction)\s*=\s*(["'])(.*?)\2/gi, (todo, a: string, c: string, v: string) => (a.toLowerCase() === "href" && HREF_SEGURO.test(v.trim()) ? todo : ` ${a}=${c}#${c}`))
    .replace(/\s+src\s*=\s*(["'])(.*?)\1/gi, (todo, c: string, v: string) => (r.medios.includes(v.trim()) ? todo : ` src=${c}${FOTO_RELLENO}${c}`))
    .replace(/\s+(srcset|style)\s*=\s*("[^"]*"|'[^']*')/gi, (todo, a: string, v: string) => (a.toLowerCase() === "style" && !/url\(|expression|javascript:/i.test(v) ? todo : ""))
    .trim();
}

// ---- Revisar lo que propone la IA ----

const PANTALLA_TEXTO: Record<Pantalla, string> = { todas: "", computadora: " en la computadora", tableta: " en la tableta", telefono: " en el teléfono" };

/**
 * Pasa la respuesta del modelo a cambios que el editor puede aplicar sin riesgo. Descarta los que nombran
 * piezas que no existen, estilos fuera de la lista, enlaces raros o fotos que no son del negocio.
 */
const sinTildes = (t: string | undefined) => (t ?? "").toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").trim();

function tipoDe(t: string): TipoCambio | null {
  const k = sinTildes(t).replace(/[\s_-]/g, "");
  return TIPOS_CAMBIO.find((x) => x.toLowerCase() === k) ?? null;
}

const SINONIMOS_PANTALLA: Record<string, Pantalla> = {
  todas: "todas", todo: "todas", all: "todas", computadora: "computadora", escritorio: "computadora", desktop: "computadora", pc: "computadora",
  tableta: "tableta", tablet: "tableta", ipad: "tableta", telefono: "telefono", celular: "telefono", movil: "telefono", mobile: "telefono", phone: "telefono",
};
const SINONIMOS_DONDE: Record<string, Donde> = { antes: "antes", before: "antes", arriba: "antes", despues: "despues", after: "despues", abajo: "despues", dentro: "dentro", inside: "dentro", adentro: "dentro" };
const SINONIMOS_TEMA: Record<string, (typeof TEMAS)[number]> = {
  limpio: "limpio", claro: "limpio", blanco: "limpio", light: "limpio", nocturno: "nocturno", oscuro: "nocturno", negro: "nocturno", dark: "nocturno", noche: "nocturno",
  ...Object.fromEntries(TEMAS.map((t) => [t, t])), crema: "calido", revista: "calido", warm: "calido",
  natural: "huerta", elegante: "bosque", portafolio: "galeria", suave: "agua", deportivo: "cancha", alegre: "fruta", sereno: "consulta",
  glassmorphism: "cristal", glasmorfismo: "cristal", glassmorfismo: "cristal", glass: "cristal", vidrio: "cristal", translucido: "cristal", "gradient mesh": "cristal", "mesh gradient": "cristal", malla: "cristal",
  neumorphism: "relieve", neumorfismo: "relieve", neumorfico: "relieve", "soft ui": "relieve", volumen: "relieve",
};
const NOMBRA: Record<Exclude<Pantalla, "todas">, RegExp> = {
  telefono: /tel[eé]fono|celular|m[oó]vil|pantalla (chica|peque)/i,
  tableta: /tableta|tablet|ipad/i,
  computadora: /computadora|escritorio|laptop|port[aá]til|\bpc\b|pantalla grande/i,
};
/** El estilo de toda la web cambia sólo si el pedido habla de eso (un modelo chico lo usa para «el fondo de la portada»). */
const PIDE_ESTILO_WEB = /estilo|toda la (web|p[aá]gina)|oscur|clar[oa]|nocturn|c[aá]lid|limpi|tema|aspecto general|huerta|velada|bosque|galer[ií]a|agua|vitrina|cancha|fruta|consulta|natural|elegante|deportiv|alegre|seren|letras y colores|cristal|vidrio|glas|transl[uú]cid|mesh|malla|relieve|neumor|soft ui/i;

function normalizarCambio(crudo: RespuestaIa["cambios"][number], texto?: string) {
  // Si el pedido no nombra una pantalla, lo que cambia vale en todas (el modelo a veces copia la que se ve).
  const pantallaValida = (p: Pantalla | undefined): Pantalla | undefined => (texto === undefined || !p || p === "todas" || NOMBRA[p].test(texto) ? p : "todas");
  const tipo = tipoDe(crudo.tipo);
  const pantallaPedida = SINONIMOS_PANTALLA[sinTildes(crudo.pantalla)];
  return {
    ...crudo,
    tipo,
    pantalla: pantallaValida(pantallaPedida),
    donde: SINONIMOS_DONDE[sinTildes(crudo.donde)],
    tema: SINONIMOS_TEMA[sinTildes(crudo.tema)],
    movimiento: (["suave", "vivo", "profundo", "ninguno"] as const).find((m) => m === sinTildes(crudo.movimiento)) ?? (/^(no|sin|nada|off)/.test(sinTildes(crudo.movimiento)) ? "ninguno" : sinTildes(crudo.movimiento) ? "suave" : undefined),
  };
}

type Propuesta = ReturnType<typeof normalizarCambio>;
interface Arbol {
  existe: (id: string | undefined) => id is string;
  raiz: string | undefined;
  porId: Map<string, Nodo>;
  permisos: Permisos;
}

function revisarMovimiento(c: Propuesta, { existe, raiz, porId }: Arbol): Cambio | null {
  if (existe(c.id) && existe(c.destino) && c.id !== c.destino && c.id !== raiz && !esDentroDe(c.destino, c.id, porId)) {
    const pieza = nombrePieza(porId.get(c.id));
    const donde = c.donde ?? "despues";
    if (donde !== "dentro" && c.destino === raiz) return null;
    return { tipo: "mover", id: c.id, destino: c.destino, donde, descripcion: `Moví ${pieza} ${donde === "antes" ? "antes de" : donde === "despues" ? "después de" : "dentro de"} ${nombrePieza(porId.get(c.destino))}.` };
  }
  return null;
}

function revisarAgregado(c: Propuesta, rec: Recursos, { existe, raiz, porId, permisos }: Arbol): Cambio | null {
  const bloque = c.bloque ? rec.bloques.find((b) => b.id === c.bloque) : undefined;
  const html = !bloque && c.html ? limpiarHtml(limpiarHtmlIa(c.html, rec), permisos) : "";
  if (!bloque && !html) return null;
  const destino = existe(c.destino) ? c.destino : undefined;
  const donde = destino ? (c.donde ?? "despues") : "dentro";
  if (destino === raiz && donde !== "dentro") return null;
  return { tipo: "agregar", ...(bloque ? { bloque: bloque.id } : { html }), destino, donde, descripcion: `Agregué ${bloque ? `«${bloque.nombre}»` : "una pieza nueva"}${destino ? ` ${donde === "antes" ? "antes de" : donde === "despues" ? "después de" : "dentro de"} ${nombrePieza(porId.get(destino))}` : ""}.` };
}

function revisarPagina(c: Propuesta, rec: Recursos, texto?: string): Cambio | null {
  switch (c.tipo) {
    case "pagina": {
      const p = rec.paginas.find((x) => x.id === c.pagina);
      if (p) return { tipo: "pagina", pagina: p.id, descripcion: `Cambié toda la página por «${p.nombre}».` };
      break;
    }
    case "estiloWeb":
      if (c.tema && texto !== undefined && !PIDE_ESTILO_WEB.test(texto)) break;
      if (c.tema || c.movimiento) {
        return { tipo: "estiloWeb", ...(c.tema ? { tema: c.tema } : {}), ...(c.movimiento ? { movimiento: c.movimiento } : {}), descripcion: c.tema ? "Cambié el estilo de toda la web." : c.movimiento === "profundo" ? "Las secciones llegan desde el fondo al bajar." : c.movimiento === "vivo" ? "La portada entra palabra por palabra y lo demás, uno tras otro." : c.movimiento === "suave" ? "Las secciones aparecen con suavidad al bajar." : "Quité el movimiento al bajar." };
      }
      break;
  }
  return null;
}

/** Sólo las propiedades permitidas y con valores seguros; null si no queda ninguna. */
function revisarEstilo(c: Propuesta, rec: Recursos, pieza: string, permisos: Permisos): Cambio | null {
  const estilos: Record<string, string> = {};
  for (const e of (c.estilos ?? []).slice(0, 20)) {
    const prop = e.propiedad.trim().toLowerCase();
    const v = PROPIEDADES.has(prop) ? valorSeguro(prop, e.valor, rec) : null;
    if (v) estilos[prop] = v;
  }
  // Los brillos que nadie pidió se quitan, salvo que el cambio sea sólo eso.
  const sobran = permisos.brillos ? [] : Object.keys(estilos).filter((p) => esBrillo(p, estilos[p]!));
  if (sobran.length < Object.keys(estilos).length) for (const p of sobran) delete estilos[p];
  if (!Object.keys(estilos).length) return null;
  const pantalla = c.pantalla ?? "todas";
  return { tipo: "estilo", id: c.id!, estilos, pantalla, descripcion: `Cambié cómo se ve ${pieza}${PANTALLA_TEXTO[pantalla]}.` };
}

function revisarContenido(c: Propuesta, rec: Recursos, { existe, raiz, porId, permisos }: Arbol): Cambio | null {
  if (!existe(c.id)) return null;
  const nodo = porId.get(c.id);
  const pieza = nombrePieza(nodo);
  switch (c.tipo) {
    case "texto":
      if (c.texto?.trim() && nodo?.tipo !== "image") {
        const texto = permisos.emojis ? c.texto.trim() : sinAdornos(c.texto.trim());
        return { tipo: "texto", id: c.id, texto, descripcion: `Cambié ${pieza} por «${corto(texto, 48)}».` };
      }
      break;
    case "estilo":
      return revisarEstilo(c, rec, pieza, permisos);
    case "quitar":
      if (c.id !== raiz) return { tipo: "quitar", id: c.id, descripcion: `Quité ${pieza}.` };
      break;
    case "duplicar":
      if (c.id !== raiz) return { tipo: "duplicar", id: c.id, descripcion: `Hice una copia de ${pieza}.` };
      break;
    case "reemplazar": {
      const html = c.id !== raiz && c.html ? limpiarHtml(limpiarHtmlIa(c.html, rec), permisos) : "";
      if (html) return { tipo: "reemplazar", id: c.id, html, descripcion: `Rehice ${pieza}.` };
      break;
    }
    case "enlace": {
      const href = c.href?.trim() ?? "";
      if (HREF_SEGURO.test(href)) return { tipo: "enlace", id: c.id, href, descripcion: `${pieza.charAt(0).toUpperCase()}${pieza.slice(1)} ahora lleva a ${corto(href.replace(/^mailto:|^tel:/, ""), 40)}.` };
      break;
    }
    case "imagen":
      if (c.src && rec.medios.includes(c.src)) return { tipo: "imagen", id: c.id, src: c.src, descripcion: `Puse otra foto en ${pieza}.` };
      break;
  }
  return null;
}

export function revisarCambios(r: RespuestaIa, pedido: Pick<PedidoIa, "nodos" | "pantalla"> & { pedido?: string; seleccion?: string | null }, rec: Recursos): { cambios: Cambio[]; descartados: number } {
  const porId = new Map(pedido.nodos.map((n) => [n.id, n]));
  const raiz = pedido.nodos.find((n) => n.padre === null)?.id;
  const existe = (id: string | undefined): id is string => !!id && porId.has(id);
  const arbol = { porId, raiz, existe, permisos: permisosDe(pedido.pedido ?? "", pedido.nodos.map((n) => n.texto)) };
  const cambios: Cambio[] = [];
  let descartados = 0;
  for (const crudo of r.cambios.slice(0, 20)) {
    const c = normalizarCambio(crudo, pedido.pedido);
    let hecho: Cambio | null;
    switch (c.tipo) {
      case "mover":
        hecho = revisarMovimiento(c, arbol);
        break;
      case "agregar":
        hecho = revisarAgregado(c, rec, arbol);
        break;
      case "pagina":
      case "estiloWeb":
        hecho = revisarPagina(c, rec, pedido.pedido);
        break;
      default:
        hecho = revisarContenido(c, rec, arbol);
    }
    if (hecho) cambios.push(hecho);
    else descartados++;
  }
  return { cambios: conNombrados(cambios, pedido, rec), descartados };
}

function esDentroDe(id: string, ancestro: string, porId: Map<string, Nodo>): boolean {
  for (let n = porId.get(id); n?.padre; n = porId.get(n.padre)) if (n.padre === ancestro) return true;
  return false;
}

// ---- El pedido al modelo ----

/** La página en pocas líneas: una pieza por línea, con sangría según dónde está. */
export function mapaTexto(nodos: Nodo[], seleccion: string | null): string {
  const porId = new Map(nodos.map((n) => [n.id, n]));
  const nivel = (n: Nodo) => {
    let k = 0;
    for (let p = n.padre && porId.get(n.padre); p; p = p.padre ? porId.get(p.padre) : undefined) k++;
    return k;
  };
  return nodos
    .map((n) => {
      const partes = [`${n.id}`, n.tipo === "default" ? n.tag : `${n.tipo}/${n.tag}`];
      if (n.clases) partes.push(`.${n.clases.split(/\s+/).slice(0, 4).join(".")}`);
      if (n.texto) partes.push(`"${corto(n.texto, 90)}"`);
      if (n.src) partes.push(`src=${n.src.startsWith("data:") ? "(foto de ejemplo)" : n.src}`);
      if (n.href) partes.push(`href=${n.href}`);
      if (n.id === seleccion) partes.push("← ELEGIDA");
      if (n.actual) partes.push(`ahora: ${Object.entries(n.actual).map(([k, v]) => `${k}:${v}`).join("; ")}`);
      return `${"  ".repeat(nivel(n))}${partes.join(" ")}`;
    })
    .join("\n");
}

export const SISTEMA_IA = `Eres quien edita una página web en un editor visual, a pedido de su dueño. Respondes SÓLO con JSON: {"respuesta": "...", "cambios": [...]}.
"respuesta": una o dos frases cortas en español, tuteando y en palabras simples, que dicen qué hiciste, sin código ni nombres técnicos (nada de var(--…), px o CSS). Si el pedido no se entiende o no se puede, "cambios" va vacío y en "respuesta" preguntas o explicas qué sí puedes hacer.
Cada cambio tiene "tipo" y sus datos. Los "id" son los de la lista de piezas; nunca inventes uno.
- {"tipo":"texto","id","texto"}: cambia el texto de un título, párrafo, botón o enlace (texto plano).
- {"tipo":"estilo","id","estilos":[{"propiedad","valor"}],"pantalla"}: CSS de esa pieza. "pantalla": "todas" (por defecto), "computadora", "tableta" o "telefono" (sólo si lo piden para esa pantalla).
- {"tipo":"quitar","id"} · {"tipo":"duplicar","id"} · {"tipo":"mover","id","destino","donde":"antes"|"despues"|"dentro"}.
- {"tipo":"agregar","bloque","destino","donde"}: agrega una pieza de la lista de piezas para agregar. Sin "destino" va al final de la página.
- {"tipo":"agregar","html","destino","donde"} o {"tipo":"reemplazar","id","html"}: sólo si ninguna pieza de la lista sirve. HTML simple (section, div, h2, h3, p, ul, li, a class="boton", img) que usa las variables del estilo, sin scripts ni estilos de fuera.
- {"tipo":"enlace","id","href"}: a dónde lleva un botón o enlace (https://, mailto:, tel:, #seccion; WhatsApp: https://wa.me/<número sin +>).
- {"tipo":"imagen","id","src"}: pone una de las fotos del negocio (sólo esas direcciones).
- {"tipo":"pagina","pagina"}: cambia TODA la página por una página lista. Sólo si piden una página entera nueva.
- {"tipo":"estiloWeb","tema"} con uno de los temas de «Estilo actual»; o {"tipo":"estiloWeb","movimiento":"suave"|"vivo"|"profundo"|"ninguno"} ("vivo" = con más vida o animación).
Reglas:
- Haz exactamente lo que piden, nada más. Si hay una pieza ELEGIDA y el pedido no nombra otra, el cambio es sobre ella (o sobre la sección que la contiene si piden algo de la sección).
- El fondo, los espacios y el alto son de la SECCIÓN (section, header o footer; la portada es la section con clase "portada"), no de su título. Si cambias el fondo, cambia también el color de sus textos para que se lean (sobre var(--acento) va var(--sobre-acento)).
- "pantalla" es "todas" salvo que el pedido nombre el teléfono, la tableta o la computadora.
- "estiloWeb" cambia TODA la web: úsalo sólo si piden cambiar el estilo general. Para el fondo o el color de una sección, usa "estilo" sobre esa sección.
- Una sección nueva con contenido (horarios, precios, equipo, servicios…): usa "agregar" con "html": <section><div class="ancho"><h2>Título</h2>…</div></section> con sus textos; los datos que falten van como "Escribe aquí …". Una pieza vacía de la lista no sirve para eso.
- «El color de mi marca» o «mi color» es var(--acento) (y el texto encima, var(--sobre-acento)): se pone con "estilo" sobre la pieza o la sección, nunca cambiando el estilo de la web.
- Para colores usa las variables del estilo cuando encajen: var(--acento), var(--sobre-acento), var(--fondo), var(--superficie), var(--tinta), var(--tenue), var(--borde); o un color #rrggbb si piden uno concreto. Cuida que el texto se lea sobre su fondo.
- Tamaños: un valor concreto en px o rem. «Más grande» = 1,3 veces lo de "ahora" (si mide 48px, pon 62px); «más chico» = 0,75 veces.
- Nunca inventes datos del negocio: precios, horarios, opiniones, premios, cifras, direcciones o teléfonos que no estén en los datos. Donde falten, escribe "Escribe aquí …" para que el dueño lo complete.
- Para textos nuevos, escribe como el negocio le habla a su cliente: frases cortas, claras y en el idioma de la web. Di qué hace y para quién, sin eslóganes ni frases que sirvan para cualquier negocio («la mejor calidad», «soluciones a tu medida»). Un botón son 2 a 4 palabras que dicen qué pasa al tocarlo.
- Una sección nueva se ve parte de la página: mismas letras, colores y espacios. Evita lo que se ve genérico: tres tarjetas iguales, etiquetas pequeñas sobre cada título, brillos, degradados morados, emojis y números 01/02/03 de adorno.
- Si nombran un estilo de diseño: «glassmorphism», «vidrio» o «gradient mesh» es el tema cristal; «neumorphism» o «soft UI» es el tema relieve; «bento», «bento grid» o «mosaico» es la pieza geeper-beneficios-mosaico, con los textos que ya tiene la página. Si piden varios juntos, haz un cambio por cada uno.
- Las piezas «Con movimiento» van sólo si piden animación o algo que se mueva, y una sola por página. «Números que suben» necesita cifras que te haya dado el dueño.
- Si nombran un movimiento, usa su pieza: fundido o crossfade → «Fotos que se funden»; elemento compartido, shared element o que una foto se abra → «Fotos que se agrandan al tocarlas»; magnificación, magnification, lupa o como el Dock → «Fila que crece al pasar el ratón»; desenfoque, blur o que se enfoque → «Título que se enfoca».`;

export function promptIa(web: Web, p: PedidoIa, rec: Recursos): string {
  const n = web.negocio;
  const datos = [
    `Nombre: ${n.nombre}`,
    n.descripcion && `Qué hace: ${n.descripcion}`,
    n.ciudad && `Ciudad: ${n.ciudad}`,
    n.direccion && `Dirección: ${n.direccion}`,
    n.whatsapp && `WhatsApp: ${n.whatsapp}`,
    n.telefono && `Teléfono: ${n.telefono}`,
    n.correo && `Correo: ${n.correo}`,
    n.enlace && `Su página o red: ${n.enlace}`,
    `Idioma de la web: ${n.idioma}`,
    `Estilo actual: ${estiloEnUso(web) === "marca" ? "el de la marca, igual que su página (no lo cambies si no te lo piden)" : web.estilo.tema} (hay: ${TEMAS.map((t) => `${t} = ${ESTILOS[t].descripcion.toLowerCase()}`).join("; ")}); movimiento al bajar: ${web.estilo.movimiento}`,
  ].filter(Boolean);
  const historial = p.historial.map((h) => `${h.quien === "tu" ? "Dueño" : "Tú"}: ${h.texto}`).join("\n");
  return [
    guiaDelPedido(p.pedido, true),
    "DATOS DEL NEGOCIO",
    datos.join("\n"),
    "",
    `PIEZAS DE LA PÁGINA (id, tipo/etiqueta, clases, texto). La persona está viendo: ${p.pantalla}.`,
    mapaTexto(p.nodos, p.seleccion) || "(la página está vacía)",
    "",
    "PIEZAS PARA AGREGAR (bloque: nombre)",
    rec.bloques.map((b) => `${b.id}: ${b.nombre} (${b.categoria})`).join("\n"),
    "",
    "PÁGINAS LISTAS (pagina: nombre)",
    rec.paginas.map((x) => `${x.id}: ${x.nombre}. ${x.descripcion}`).join("\n"),
    "",
    "FOTOS DEL NEGOCIO",
    rec.medios.length ? rec.medios.join("\n") : "(todavía no subió fotos)",
    "",
    `LETRAS DISPONIBLES: var(--titulos), var(--texto), ${rec.familias.join(", ")}`,
    historial && `\nLO ÚLTIMO QUE HABLARON\n${historial}`,
    "",
    `PEDIDO DEL DUEÑO: ${p.pedido}`,
  ]
    .filter((l) => l !== "")
    .join("\n");
}
