/**
 * «Traer de tu página»: lo que vende una web, con su precio, para el catálogo de Marketing. La abre como un
 * visitante y junta tres lecturas: lo que se ve, los datos que declara para buscadores y las respuestas JSON que
 * pide por dentro (la idea de reverse-api-engineer, de kalil0321, MIT; sin su código). Sin IA y sin tarjeta.
 *
 * No inventa: un producto entra si su nombre se lee en la página o ella lo declara como `Product`, y su precio se
 * copia tal como se ve. Si no se ve, queda el declarado con su moneda; si tampoco, vacío. La persona elige.
 */
import { abrirPagina } from "./marca-web";

export interface ProductoWeb { nombre: string; que: string; precio: string; enlace: string }
interface Lectura {
  url: string;
  texto: string;
  tarjetas: { nombre: string; precio: string; enlace: string }[];
  enlaces: { texto: string; href: string }[];
  /** Cada bloque JSON: el de la página y el de sus pedidos. */
  datos: string[];
}

const MAX_PRODUCTOS = 60;
const MAX_JSON = 2_000_000;
const MONEDA = String.raw`(?:US\$|RD\$|S\/\.?|R\$|[$€£₡]|\b(?:CRC|USD|MXN|EUR|COP|GTQ|PEN|ARS|CLP)\b)`;
const CIFRA = String.raw`\d+(?:[.,\s]\d{3})*(?:[.,]\d{1,2})?(?!\d)`;
/** «₡12 000», «desde $9 al mes», «25 €». También corre dentro de la página. */
export const PRECIO = String.raw`(?:(?:desde|from)\s+)?(?:${MONEDA}\s?${CIFRA}|${CIFRA}\s?${MONEDA})(?:\s?(?:\/|al|por|per|a)\s?(?:mes|año|month|year|mo|hora|hour|noche|night|persona|person)\b)?`;

/** «12 000», «12.000» y «1,299.50» → número. Sólo es decimal lo que va tras el último signo con 1 o 2 cifras. */
export function valorDe(precio: string): number {
  const n = precio.match(/\d[\d.,\s]*/)?.[0].trim() ?? "";
  const m = n.match(/^(.*?)(?:[.,](\d{1,2}))?$/s)!;
  return Number(`${m[1]!.replace(/\D/g, "")}.${m[2] ?? 0}`);
}

const LEER = `(() => {
  const limpio = (s) => (s || '').replace(/\\s+/g, ' ').trim();
  const RE = new RegExp(${JSON.stringify(PRECIO)}, 'i');
  const TITULO = 'h1, h2, h3, h4, h5, h6, [class*="title" i], [class*="name" i], [class*="titulo" i], [class*="nombre" i]';
  // El precio anterior (tachado) no es el precio.
  const leer = (e) => {
    const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
    let t = '';
    for (let x = w.nextNode(); x; x = w.nextNode()) if (!x.parentElement.closest('del, s, strike, script, style, noscript')) t += x.data + ' ';
    return limpio(t);
  };
  const seVe = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
  // «Una luz en el…»: el nombre entero suele ir en el title del encabezado o de su enlace.
  const entero = (h) => {
    const t = leer(h), corto = t.replace(/\\s*(\\.{3}|…)$/, '');
    const largo = corto === t ? '' : [h, h.querySelector('[title]'), h.closest('[title]')].map((x) => limpio(x?.getAttribute('title'))).find((x) => x.startsWith(corto));
    return largo || t;
  };
  const tarjetas = [];
  const vistas = new Set();
  for (const e of document.querySelectorAll('body *')) {
    if (tarjetas.length >= 200) break;
    if (e.children.length > 6 || e.closest('script, style, noscript, del, s, strike, header, footer, nav') || !seVe(e)) continue;
    const suyo = leer(e);
    if (suyo.length > 40 || !RE.test(suyo)) continue;
    let c = e, titulos = [];
    for (let i = 0; i < 7 && c.parentElement && c.parentElement !== document.body && !titulos.length; i++) {
      c = c.parentElement;
      titulos = Array.from(c.querySelectorAll(TITULO)).filter((h) => seVe(h) && !h.contains(e) && !e.contains(h) && leer(h).length > 1 && !RE.test(leer(h)));
    }
    // Varios encabezados distintos: es la lista entera, no se sabe de cuál es el precio.
    const reales = titulos.filter((h) => /^H[1-6]$/.test(h.tagName));
    if (!titulos.length || new Set(reales.map(leer)).size > 1 || vistas.has(c)) continue;
    vistas.add(c);
    const a = c.closest('a[href]') || (reales[0] || titulos[0]).closest('a[href]') || c.querySelector('a[href]');
    tarjetas.push({ nombre: entero(reales[0] || titulos[0]), precio: leer(c).match(RE)?.[0] || '', enlace: a ? a.href : '' });
  }
  return {
    url: location.href, texto: limpio(document.body.innerText).slice(0, 400000), tarjetas,
    enlaces: Array.from(document.querySelectorAll('a[href]')).slice(0, 1500).map((a) => ({ texto: limpio(a.textContent), href: a.href })).filter((a) => a.texto && a.texto.length < 200),
    datos: Array.from(document.querySelectorAll('script[type="application/ld+json"], script[type="application/json"]')).map((s) => s.textContent || '').filter((t) => t.length < ${MAX_JSON}),
  };
})()`;

type Objeto = Record<string, unknown>;
const esObjeto = (v: unknown): v is Objeto => !!v && typeof v === "object" && !Array.isArray(v);
const plano = (v: unknown) => (typeof v === "string" ? v.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#0?39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim() : "");
const clave = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
const primero = (o: Objeto, ...campos: string[]) => campos.map((c) => plano(o[c])).find(Boolean) ?? "";

/** El precio que trae un objeto: suelto, en su oferta o en su primera variante. */
function precioDe(o: Objeto): { valor: number; moneda: string } | null {
  for (const x of [o, o.offers, o.prices, o.price, o.priceRange, o.variants].flatMap((v) => (Array.isArray(v) ? v.slice(0, 1) : [v])).filter(esObjeto)) {
    const crudo = x.salePrice ?? x.sale_price ?? x.price ?? x.precio ?? x.lowPrice ?? x.amount;
    const valor = typeof crudo === "number" ? crudo : typeof crudo === "string" && /\d/.test(crudo) ? valorDe(crudo) : NaN;
    // WooCommerce manda «120000» y dice aparte cuántas cifras son decimales.
    if (valor > 0) return { valor: valor / 10 ** (Number(x.currency_minor_unit) || 0), moneda: primero(x, "priceCurrency", "currencyCode", "currency_code", "currency", "moneda") };
  }
  return null;
}

/** Une las lecturas (pura). */
export function productosDe(l: Lectura): ProductoWeb[] {
  const texto = clave(l.texto);
  const vistos = [...new Set(l.texto.match(new RegExp(PRECIO, "gi")) ?? [])];
  const host = new URL(l.url).host;
  const enlaceDe = (href: string, nombre: string): string => {
    const suyo = l.enlaces.find((a) => clave(a.texto) === clave(nombre))?.href;
    for (const h of [href, suyo]) {
      const u = h ? URL.parse(h, l.url) : null;
      if (u && /^https?:$/.test(u.protocol) && u.host === host && u.href.length <= 500) return u.href;
    }
    return "";
  };
  const salida = new Map<string, ProductoWeb>();
  const poner = (nombre: string, precio: string, enlace: string, que = "") => {
    if (nombre.length < 2 || nombre.length > 120) return;
    const p = salida.get(clave(nombre));
    // Lo que se ve va primero; los datos de adentro sólo llenan lo que falta.
    salida.set(clave(nombre), {
      nombre: nombre.length > 80 ? nombre.slice(0, 80).replace(/\s+\S*$/, "") : nombre, que: p?.que || (clave(que) === clave(nombre) ? "" : que.slice(0, 300)),
      precio: p?.precio || precio.replace(/^(\D*[$€£₡])\s+(?=\d)/, "$1").slice(0, 60), enlace: p?.enlace || enlaceDe(enlace, nombre),
    });
  };
  for (const t of l.tarjetas) if (valorDe(t.precio) > 0) poner(t.nombre, t.precio, t.enlace);

  const mirar = (v: unknown, hondo: number): void => {
    if (hondo > 14 || !v || typeof v !== "object") return;
    if (Array.isArray(v)) return v.forEach((x) => mirar(x, hondo + 1));
    const o = v as Objeto;
    const nombre = primero(o, "name", "title", "nombre", "titulo");
    const declarado = [o["@type"]].flat().includes("Product");
    const p = precioDe(o);
    if (nombre && p && (declarado || texto.includes(clave(nombre)))) {
      // Hay tiendas que mandan centavos: vale el que coincide con uno a la vista.
      const visto = [p.valor, p.valor / 100].map((n) => vistos.find((x) => Math.abs(valorDe(x) - n) < 0.005)).find(Boolean);
      poner(nombre, visto ?? (declarado && p.moneda ? `${p.moneda} ${p.valor}` : ""), primero(o, "url", "permalink", "link", "href", "enlace"), primero(o, "short_description", "description", "descripcion"));
    }
    Object.values(o).forEach((x) => mirar(x, hondo + 1));
  };
  for (const d of l.datos) {
    try {
      mirar(JSON.parse(d), 0);
    } catch {
      /* un bloque mal escrito no cuenta */
    }
  }
  return [...salida.values()].slice(0, MAX_PRODUCTOS);
}

/** Abre la página, la baja entera (muchas tiendas cargan al bajar) y devuelve lo que vende. */
export async function leerProductos(url: string): Promise<ProductoWeb[]> {
  const pedidos: Promise<string>[] = [];
  const alResponder = (r: import("playwright-core").Response) => {
    if (pedidos.length < 80 && r.ok() && /\bjson\b/.test(r.headers()["content-type"] ?? "")) pedidos.push(r.text().catch(() => ""));
  };
  return abrirPagina(url, { viewport: { width: 1280, height: 900 }, alResponder }, async (page) => {
    await page.evaluate(`(async () => { for (let y = 0; y < Math.min(document.documentElement.scrollHeight, 20000); y += 700) { scrollTo({ top: y, behavior: 'instant' }); await new Promise((r) => setTimeout(r, 120)); } await new Promise((r) => setTimeout(r, 800)); })()`);
    const l = (await page.evaluate(LEER)) as Lectura;
    return productosDe({ ...l, datos: [...l.datos, ...(await Promise.all(pedidos)).filter((t) => t && t.length < MAX_JSON)] });
  });
}
