/**
 * «Sites» de ShadyAI: pasar de «Describe la web que quieres» a lo que pide «Webs» para crear una (nombre,
 * para qué es y tipo de negocio). Todo puro y sin IA: la IA entra después, cuando la persona la pide en el
 * editor («Pídeselo a la IA»). Se prueba sin disco ni red.
 */
import { llano } from "@/lib/memoria";
import type { IdPreset } from "@/lib/perfil";
import type { IdObjetivo } from "@/lib/webs/esquema";

export const MAX_DESCRIPCION = 400;

/** Ideas para empezar: cada una llena la barra con una descripción de ejemplo (clave de texto en `shadySites.ideas`). */
export const IDEAS = ["cafe", "portafolio", "evento", "tienda", "servicios", "lanzamiento"] as const;
export type Idea = (typeof IDEAS)[number];

const sinTildes = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const PRESETS: [IdPreset, RegExp][] = [
  ["restaurante", /restaurante|cafe|cafeteria|panaderia|pasteleria|comida|bar\b|pizz|taqueria|menu|food|restaurant|bakery|coffee/],
  ["belleza", /belleza|peluquer|barber|spa\b|salon|unas|manicur|masaje|estetic|beauty|hair|nails/],
  ["eventos", /boda|evento|fiesta|cumple|quince|bautizo|graduacion|wedding|party|event/],
  ["tienda", /tienda|vender|venta|producto|catalogo|shop|store|sell/],
  ["creador", /creador|influenc|youtuber|streamer|musico|artista|fotograf|portafolio|portfolio|links|enlaces/],
  ["tecnologia", /software|app\b|startup|tecnolog|programa|saas|tech/],
  ["organizacion", /iglesia|parroquia|fundacion|asociacion|voluntari|sin fines de lucro|escuela|colegio|church|nonprofit|charity|school/],
  ["servicios", /servicio|consult|abogad|contador|plomer|electric|clases|coach|agencia|service/],
];

const OBJETIVOS: [IdObjetivo, RegExp][] = [
  ["evento", /boda|evento|fiesta|cumple|quince|bautizo|graduacion|wedding|party|event/],
  ["lanzamiento", /lanzamiento|muy pronto|proximamente|cuenta regresiva|launch|coming soon/],
  ["vender", /vender|venta|tienda|producto|comprar|shop|store|sell/],
  ["mostrar", /portafolio|portfolio|galeria|mis trabajos|mostrar|gallery/],
];

export function presetDe(descripcion: string): IdPreset {
  const d = sinTildes(descripcion);
  return PRESETS.find(([, r]) => r.test(d))?.[0] ?? "generico";
}

export function objetivoDe(descripcion: string): IdObjetivo {
  const d = sinTildes(descripcion);
  return OBJETIVOS.find(([, r]) => r.test(d))?.[0] ?? "escriban";
}

// «Quiero una página web para mi panadería La Espiga en Lima» → «La Espiga»
const PEDIDO = /^\s*(?:(?:quiero|necesito|crea(?:me)?|haz(?:me)?|hazme|dame|i want|i need|create|make|build)\s+)?(?:(?:una?|the|my|an?)\s+)?(?:(?:p[aá]gina|pagina|web|sitio|site|landing|website|page)\s*(?:web)?\s*)?(?:(?:para|de|del|for|of)\s+)?(?:(?:mi|el|la|un|una|my|the)\s+)?/i;
const CORTE = /\s+(?:en|que|con|donde|para|y|in|that|with|where|and)\s+|[.,;:!?\n]/i;

/** Un nombre corto para la web, sacado de lo que se escribió. Siempre devuelve algo. */
export function nombreDe(descripcion: string, vacio = "Mi web"): string {
  const sin = descripcion.replace(PEDIDO, "").trim();
  const trozo = (sin.split(CORTE)[0] ?? "").trim().split(/\s+/).slice(0, 5).join(" ").slice(0, 60);
  if (!trozo) return vacio;
  return trozo.charAt(0).toUpperCase() + trozo.slice(1);
}

export interface ProductoSites { id: string; nombre: string }
/** El producto de la persona que el pedido nombra como destino: «una web para Mi App», no «como Mi App». */
function productoDe(texto: string, productos: readonly ProductoSites[]) {
  const d = ` ${llano(texto).replace(/[^a-z0-9]+/g, " ")} `;
  const dice = (n: string) => { const x = llano(n).replace(/[^a-z0-9]+/g, " ").trim(); return !!x && [" para ", " for "].some((p) => d.includes(`${p}${x} `)); };
  return [...productos].sort((x, y) => y.nombre.length - x.nombre.length).find((p) => dice(p.nombre) || dice(p.id));
}

export interface PedidoWeb {
  /** El id del producto de la persona (su repo). */
  producto?: string;
  negocio: { nombre: string; preset: IdPreset; descripcion?: string; idioma: string };
  objetivo: IdObjetivo;
}

/** Lo que recibe `POST /api/webs` para una web nueva a partir de lo que la persona describió. */
export function pedidoDe(descripcion: string, idioma = "es", productos: readonly ProductoSites[] = []): PedidoWeb {
  const d = descripcion.trim().replace(/\s+/g, " ");
  if (!d) throw new Error(idioma === "en" ? "Describe the website you want." : "Cuéntame cómo quieres tu web.");
  const producto = productoDe(d, productos);
  if (producto) return {
    producto: producto.id, negocio: { nombre: producto.nombre, preset: "tecnologia", descripcion: d.slice(0, MAX_DESCRIPCION), idioma }, objetivo: "escriban",
  };
  return {
    negocio: { nombre: nombreDe(d, idioma === "en" ? "My website" : "Mi web"), preset: presetDe(d), descripcion: d.slice(0, MAX_DESCRIPCION), idioma },
    objetivo: objetivoDe(d),
  };
}

export const rutaEditor = (id: string, nueva = false) => `/webs/${id}/disenar${nueva ? "?plantillas=1" : ""}`;
export const rutaPagina = (id: string) => `/webs/${id}`;

/** Sólo una dirección por sí sola activa la importación. Una descripción puede mencionar otras webs. */
export function enlaceSite(texto: string) {
  const valor = texto.trim();
  if (!valor || /\s/.test(valor) || valor.length > 2000) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(valor) ? valor : "https://" + valor);
    if (u.username || u.password || !/^[\w.-]+\.[a-z]{2,}$/i.test(u.hostname)) return null;
    return u;
  } catch { return null; }
}

/** Una sola referencia explícita. La persona decide si usarla o conservar la descripción. */
export function separarReferencia(texto: string) {
  const urls = texto.match(/https?:\/\/[^\s]+/gi);
  if (urls?.length !== 1) return null;
  const url = urls[0]!;
  const enlace = enlaceSite(url);
  const instrucciones = texto.replace(url, "").trim();
  return enlace && instrucciones ? { enlace: enlace.href, instrucciones } : null;
}
