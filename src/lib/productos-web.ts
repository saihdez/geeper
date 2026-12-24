/**
 * «Sacar catálogo de una web»: lo que vende una web, con su precio, para el catálogo de Marketing. La abre como un
 * visitante y junta tres lecturas: lo que se ve, los datos que declara para buscadores y las respuestas JSON que
 * pide por dentro (la idea de reverse-api-engineer, de kalil0321, MIT; sin su código). Sin IA y sin tarjeta.
 *
 * No inventa: un producto entra si su nombre se lee en la página o ella lo declara como `Product`, y su precio se
 * copia tal como se ve. Si no se ve, queda el declarado con su moneda; si tampoco, vacío. La persona elige.
 *
 * Con `todo` lee la tienda entera: Shopify y WooCommerce publican su catálogo en JSON (con SKU y variantes, cada
 * una como producto, que es como entran a Farol); en las demás se sigue el botón «Siguiente».
 */
import type { Page, Response } from "playwright-core";
import { duracionDe, PRECIO, valorDe, type ProductoWeb } from "./catalogo-web";
import { abrirPagina } from "./marca-web";

interface Lectura {
  url: string;
  texto: string;
  tarjetas: { nombre: string; precio: string; enlace: string; texto?: string }[];
  enlaces: { texto: string; href: string }[];
  /** Cada bloque JSON: el de la página y el de sus pedidos. */
  datos: string[];
  siguiente?: string;
}

/** Lo que Farol acepta por archivo. */
const MAX_PRODUCTOS = 2000;
const MAX_PAGINAS = 40;
const LIMITE_MS = 150_000;
const MAX_JSON = 2_000_000;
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
    tarjetas.push({ nombre: entero(reales[0] || titulos[0]), precio: leer(c).match(RE)?.[0] || '', enlace: a ? a.href : '', texto: leer(c).slice(0, 300) });
  }
  const sigue = document.querySelector('link[rel="next"], a[rel="next"]') || Array.from(document.querySelectorAll('a[href]')).find((a) => /^(siguiente|p[áa]gina siguiente|next|next page|[›»→])\\s*[›»→]?$/i.test(limpio(a.textContent)));
  return {
    siguiente: sigue ? sigue.href : '',
    url: location.href, texto: limpio(document.body.innerText).slice(0, 400000), tarjetas,
    enlaces: Array.from(document.querySelectorAll('a[href]')).slice(0, 1500).map((a) => ({ texto: limpio(a.textContent), href: a.href })).filter((a) => a.texto && a.texto.length < 200),
    datos: Array.from(document.querySelectorAll('script[type="application/ld+json"], script[type="application/json"]')).map((s) => s.textContent || '').filter((t) => t.length < ${MAX_JSON}),
  };
})()`;

type Objeto = Record<string, unknown>;
const esObjeto = (v: unknown): v is Objeto => !!v && typeof v === "object" && !Array.isArray(v);
const plano = (v: unknown) => (typeof v === "string" ? v.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#0?39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim() : "");
const clave = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
type Extra = Pick<ProductoWeb, "sku" | "codigo" | "categoria" | "duracion">;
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

/** SKU, código de barras y categoría, si los trae. */
function extraDe(o: Objeto): Extra {
  const v = Array.isArray(o.variants) && esObjeto(o.variants[0]) ? o.variants[0] : {};
  const texto = (x: unknown) => (typeof x === "number" ? String(x) : plano(x));
  const c = Array.isArray(o.categories) ? o.categories[0] : o.category;
  const codigo = [o.gtin13, o.gtin12, o.gtin, o.gtin8, o.barcode, v.barcode].map(texto).find((x) => /^\d{8,14}$/.test(x));
  const sku = [o.sku, v.sku].map(texto).find(Boolean)?.slice(0, 64), categoria = (esObjeto(c) ? primero(c, "name") : plano(c) || primero(o, "product_type")).slice(0, 120);
  return { ...(sku && { sku }), ...(codigo && { codigo }), ...(categoria && { categoria }) };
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
  const poner = (nombre: string, precio: string, enlace: string, que = "", extra: Extra = {}) => {
    if (nombre.length < 2 || nombre.length > 200) return;
    const p = salida.get(clave(nombre));
    // Lo que se ve va primero; los datos de adentro sólo llenan lo que falta.
    salida.set(clave(nombre), {
      ...extra, ...p, nombre: p?.nombre ?? nombre, que: p?.que || (clave(que) === clave(nombre) ? "" : que.slice(0, 300)),
      precio: p?.precio || precio.replace(/^(\D*[$€£₡])\s+(?=\d)/, "$1").slice(0, 60), enlace: p?.enlace || enlaceDe(enlace, nombre),
    });
  };
  for (const t of l.tarjetas) if (valorDe(t.precio) > 0) {
    const duracion = duracionDe(t.texto ?? "");
    poner(t.nombre, t.precio, t.enlace, "", duracion ? { duracion } : {});
  }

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
      poner(nombre, visto ?? (declarado && p.moneda ? `${p.moneda} ${p.valor}` : ""), primero(o, "url", "permalink", "link", "href", "enlace"), primero(o, "short_description", "description", "descripcion"), extraDe(o));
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

/** El catálogo de Shopify, con una fila por variante (pura). */
export function deShopify(productos: Objeto[], signo: string, origen: string): ProductoWeb[] {
  return productos.flatMap((p) => (Array.isArray(p.variants) ? p.variants.filter(esObjeto) : []).map((v) => {
    const cual = primero(v, "title"), valor = valorDe(primero(v, "price"));
    return {
      ...extraDe({ ...p, variants: [v] }), nombre: `${primero(p, "title")}${cual && cual !== "Default Title" ? ` - ${cual}` : ""}`.slice(0, 200),
      que: primero(p, "body_html").slice(0, 300), precio: valor > 0 && signo ? `${signo}${valor}` : "", enlace: `${origen}/products/${primero(p, "handle")}`,
    };
  }));
}

/** El de WooCommerce (Store API): el precio viene en centavos, con cuántas cifras son decimales (pura). */
export function deWoo(productos: Objeto[]): ProductoWeb[] {
  return productos.map((p) => {
    const d = precioDe(p), signo = esObjeto(p.prices) ? plano(p.prices.currency_symbol) || d?.moneda : "";
    return { ...extraDe(p), nombre: primero(p, "name").slice(0, 200), que: primero(p, "short_description", "description").slice(0, 300), precio: d && signo ? `${signo}${d.valor}` : "", enlace: primero(p, "permalink") };
  });
}

/** El catálogo que publica la tienda; null si no es de las que lo hacen. */
async function delCatalogo(page: Page, vistos: string[], vence: number): Promise<{ productos: ProductoWeb[]; completo: boolean } | null> {
  const pedir = (ruta: string) => page.evaluate(async (r) => { try { const x = await fetch(r, { headers: { accept: "application/json" } }); return x.ok ? ((await x.json()) as unknown) : null; } catch { return null; } }, ruta);
  const origen = new URL(page.url()).origin;
  const wp = await page.evaluate(`document.querySelector('link[rel="https://api.w.org/"]')?.href || ''`) as string;
  const moneda = await page.evaluate(`window.Shopify?.currency?.active || ''`) as string;
  // El signo que ya usa la página; si no se ve ninguno, el código que declara la tienda.
  const signo = vistos.map((v) => v.match(/US\$|RD\$|R\$|[$€£₡]/)?.[0]).find(Boolean) ?? (moneda ? `${moneda} ` : "");
  const tiendas = [
    ...(wp ? [{ por: 100, ruta: (n: number) => `${wp}wc/store/v1/products?per_page=100&page=${n}`, lista: (x: unknown) => x, leer: deWoo }] : []),
    { por: 250, ruta: (n: number) => `/products.json?limit=250&page=${n}`, lista: (x: unknown) => (esObjeto(x) ? x.products : null), leer: (l: Objeto[]) => deShopify(l, signo, origen) },
  ];
  for (const t of tiendas) {
    const productos: ProductoWeb[] = [];
    let completo = false;
    for (let n = 1; !completo && productos.length < MAX_PRODUCTOS && Date.now() < vence; n++) {
      const l = t.lista(await pedir(t.ruta(n)));
      if (!Array.isArray(l)) break;
      productos.push(...t.leer(l.filter(esObjeto)).filter((p) => p.nombre));
      completo = l.length < t.por;
    }
    if (productos.length) return { productos: productos.slice(0, MAX_PRODUCTOS), completo: completo && productos.length <= MAX_PRODUCTOS };
  }
  return null;
}

/**
 * Abre la página, la baja entera (muchas tiendas cargan al bajar) y devuelve lo que vende. `completo: false` si
 * con `todo` no alcanzó el tiempo o el tope.
 */
export async function leerProductos(url: string, todo = false): Promise<{ productos: ProductoWeb[]; completo: boolean }> {
  let pedidos: Promise<string>[] = [];
  const vence = Date.now() + LIMITE_MS;
  const alResponder = (r: Response) => {
    if (pedidos.length < 80 && r.ok() && /\bjson\b/.test(r.headers()["content-type"] ?? "")) pedidos.push(r.text().catch(() => ""));
  };
  return abrirPagina(url, { viewport: { width: 1280, height: 900 }, alResponder }, async (page) => {
    const salida = new Map<string, ProductoWeb>();
    const leidas = new Set<string>();
    for (;;) {
      await page.evaluate(`(async () => { for (let y = 0; y < Math.min(document.documentElement.scrollHeight, 20000); y += 700) { scrollTo({ top: y, behavior: 'instant' }); await new Promise((r) => setTimeout(r, 120)); } await new Promise((r) => setTimeout(r, 800)); })()`);
      const l = (await page.evaluate(LEER)) as Lectura;
      if (todo && !leidas.size) {
        const tienda = await delCatalogo(page, l.texto.match(new RegExp(PRECIO, "gi")) ?? [], vence);
        if (tienda) return tienda;
      }
      leidas.add(l.url);
      for (const p of productosDe({ ...l, datos: [...l.datos, ...(await Promise.all(pedidos)).filter((t) => t && t.length < MAX_JSON)] })) if (!salida.has(clave(p.nombre))) salida.set(clave(p.nombre), p);
      const sigue = todo && l.siguiente && new URL(l.siguiente).host === new URL(l.url).host && !leidas.has(l.siguiente) ? l.siguiente : "";
      const tope = leidas.size >= MAX_PAGINAS || salida.size >= MAX_PRODUCTOS || Date.now() > vence;
      if (!sigue || tope) return { productos: [...salida.values()].slice(0, MAX_PRODUCTOS), completo: !sigue };
      pedidos = [];
      // Una página que no abre no tira lo ya leído.
      if (!(await page.goto(sigue, { waitUntil: "load", timeout: 30_000 }).then(() => true, () => false))) return { productos: [...salida.values()], completo: false };
    }
  });
}
