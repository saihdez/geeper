/**
 * Revisa una página web o una tienda: `LEER_HECHOS` corre dentro de la página (a tamaño de teléfono) y trae lo
 * que se ve; `revisarWeb` decide con eso. Sin IA: cada revisión se puede comprobar mirando la página.
 */
import type { Revision, Veredicto } from "./tipos";

export interface HechosWeb {
  url: string;
  titulo: string;
  descripcion: string;
  h1: string[];
  texto: string;
  /** Lo que se lee sin bajar. */
  primeraPantalla: string;
  viewport: boolean;
  /** Cuántos píxeles se sale de la pantalla del teléfono. */
  desborde: number;
  imagenCompartir: boolean;
  /** Los `@type` de sus datos para buscadores. */
  datos: string[];
  enlaces: { href: string; texto: string; arriba: boolean }[];
  botones: { texto: string; arriba: boolean }[];
  formulario: boolean;
  /** Pide contraseña: es la puerta de una aplicación, no la página que ve un cliente nuevo. */
  pideClave: boolean;
  buscador: boolean;
  fotos: { src: string; ancho: number; rota: boolean }[];
  /** Para src/lib/diagnostico/buscadores.ts. */
  ordenes: string;
  canonica: string;
  subtitulos: string[];
  sinTexto: { total: number; sinTexto: number };
}

export const LEER_HECHOS = `(() => {
  const limpio = (s) => (s || '').replace(/\\s+/g, ' ').trim();
  const visible = (e) => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 1 && r.height > 1 && c.visibility !== 'hidden' && c.display !== 'none' && c.opacity !== '0'; };
  const arriba = (e) => e.getBoundingClientRect().top + scrollY < innerHeight;
  const meta = (n) => limpio(document.querySelector('meta[name="' + n + '"],meta[property="' + n + '"]')?.content);
  const datos = [];
  const tipos = (x) => { if (Array.isArray(x)) x.forEach(tipos); else if (x && typeof x === 'object') { if (x['@type']) datos.push(...[x['@type']].flat().map(String)); Object.values(x).forEach(tipos); } };
  document.querySelectorAll('script[type="application/ld+json"]').forEach((s) => { try { tipos(JSON.parse(s.textContent)); } catch {} });
  const primera = [];
  const paso = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; primera.length < 80 && (n = paso.nextNode());) { const p = n.parentElement; if (limpio(n.data) && p && !/^(SCRIPT|STYLE|NOSCRIPT)$/.test(p.tagName) && visible(p) && arriba(p)) primera.push(limpio(n.data)); }
  return {
    url: location.href, titulo: limpio(document.title), descripcion: meta('description') || meta('og:description'),
    h1: [...document.querySelectorAll('h1')].map((e) => limpio(e.innerText)).filter(Boolean).slice(0, 5),
    texto: limpio(document.body.innerText).slice(0, 40000), primeraPantalla: primera.join(' ').slice(0, 2000),
    viewport: /width|initial-scale/.test(document.querySelector('meta[name=viewport]')?.content || ''),
    desborde: Math.max(0, document.documentElement.scrollWidth - innerWidth),
    imagenCompartir: !!meta('og:image'), datos: [...new Set(datos)].slice(0, 40),
    enlaces: [...document.querySelectorAll('a[href]')].slice(0, 3000).map((a) => ({ href: a.href, texto: limpio(a.innerText || a.getAttribute('aria-label')).slice(0, 80), arriba: visible(a) && arriba(a) })),
    botones: [...document.querySelectorAll('button,[role=button],input[type=submit]')].filter(visible).slice(0, 200).map((b) => ({ texto: limpio(b.innerText || b.value || b.getAttribute('aria-label')).slice(0, 80), arriba: arriba(b) })),
    formulario: [...document.querySelectorAll('form')].some((f) => f.querySelector('input[type=email],input[type=tel],textarea')),
    pideClave: [...document.querySelectorAll('input[type=password]')].some(visible),
    buscador: !!document.querySelector('input[type=search],form[role=search],[role=search],a[href*="/search"],a[href*="/buscar"]'),
    fotos: [...document.images].filter((i) => /^https?:/.test(i.currentSrc || i.src)).slice(0, 200).map((i) => ({ src: i.currentSrc || i.src, ancho: Math.round(i.getBoundingClientRect().width), rota: i.complete && i.naturalWidth === 0 })),
    ordenes: [...document.querySelectorAll('meta[name=robots],meta[name=googlebot]')].map((m) => m.content).join(', '),
    canonica: document.querySelector('link[rel=canonical]')?.href || '',
    subtitulos: [...document.querySelectorAll('h2,h3,h4,dt,summary')].map((e) => limpio(e.textContent).slice(0, 160)).filter(Boolean).slice(0, 80),
    sinTexto: ((f) => ({ total: f.length, sinTexto: f.filter((i) => !i.hasAttribute('alt') && !i.closest('[aria-hidden=true]')).length }))([...document.images].filter((i) => i.getBoundingClientRect().width >= 80)),
  };
})()`;

const PLATAFORMAS: [string, RegExp, boolean][] = [
  ["Shopify", /cdn\.shopify\.com|Shopify\.theme|myshopify\.com/, true],
  ["WooCommerce", /plugins\/woocommerce|wc-ajax/, true],
  ["PrestaShop", /prestashop/i, true],
  ["Magento", /Mage\.Cookies|\/static\/version\d+\/frontend/, true],
  ["Wix", /static\.parastorage\.com|static\.wixstatic\.com/, false],
  ["Squarespace", /static1?\.squarespace\.com/, false],
  ["WordPress", /\/wp-content\//, false],
  ["Webflow", /assets(-global)?\.website-files\.com|data-wf-site/, false],
];
const MEDICION: [string, RegExp][] = [
  ["Google Analytics", /googletagmanager\.com\/gtag|google-analytics\.com/],
  ["Google Tag Manager", /googletagmanager\.com\/gtm/],
  ["Píxel de Meta", /connect\.facebook\.net|fbq\(/],
  ["Píxel de TikTok", /analytics\.tiktok\.com/],
  ["Google Ads", /googletagmanager\.com\/gtag\/js\?id=AW-|googleadservices\.com|gtag\(\s*["']config["']\s*,\s*["']AW-/],
  ["LinkedIn Ads", /snap\.licdn\.com/],
  ["Pinterest Ads", /s\.pinimg\.com\/ct\//],
  ["Snapchat Ads", /sc-static\.net\/scevent/],
  ["Reddit Ads", /redditstatic\.com\/ads/],
  ["Microsoft Ads", /bat\.bing\.com/],
  ["X Ads", /static\.ads-twitter\.com/],
  ["Plausible", /plausible\.io\/js/],
  ["Clarity", /clarity\.ms\/tag/],
  ["Vercel Analytics", /@vercel\/analytics|\/_vercel\/insights/],
  ["Cloudflare", /static\.cloudflareinsights\.com/],
];

/** Los que siguen a la persona por otras páginas para mostrarle anuncios: en Europa hay que pedir permiso antes. */
const DE_ANUNCIOS = /^Píxel| Ads$/;
/** Google con el permiso negado de entrada (Consent Mode) o un gestor de permisos conocido. */
const ESPERA_PERMISO = /gtag\(\s*["']consent["']\s*,\s*["']default["']|cookiebot|onetrust|cookieyes|usercentrics|iubenda|didomi|complianz|klaro/i;

export interface Huella { plataforma: string | null; tienda: boolean; medicion: string[] }

/** Con qué está hecha y si mide sus visitas, por lo que se ve en su código. */
export function huellaDe(html: string, h: Pick<HechosWeb, "datos" | "enlaces">): Huella {
  const p = PLATAFORMAS.find(([, re]) => re.test(html));
  const carrito = h.enlaces.some((e) => /\/(cart|carrito|cesta|checkout)(\/|\?|$)/i.test(e.href));
  return { plataforma: p?.[0] ?? null, tienda: !!p?.[2] || carrito || h.datos.includes("Product"), medicion: MEDICION.filter(([, re]) => re.test(html)).map(([n]) => n) };
}

/** Una página de producto de la misma tienda, para mirarla también. */
export function enlaceDeProducto(h: Pick<HechosWeb, "url" | "enlaces">): string | null {
  const host = new URL(h.url).host;
  return h.enlaces.find((e) => {
    try {
      const u = new URL(e.href);
      return u.host === host && /\/(products?|productos?|tienda|shop|p)\/[^/]{3,}/i.test(u.pathname) && !/\/(category|categoria|page|tag)\//i.test(u.pathname);
    } catch {
      return false;
    }
  })?.href ?? null;
}

const PRECIO = /(?:US\$|RD\$|[$€£₡])\s?\d|\d[\d.,]*\s?(?:€|USD|EUR|MXN|COP|pesos|euros|d[oó]lares)/i;
const OPINIONES = /\b(opiniones|rese[ñn]as|testimonios?|testimonials?|reviews?|clientes (?:dicen|opinan|felices)|lo que dicen)\b|★/i;
/** Un caso contado con nombre vale como opinión; una página de precios, como precio. */
const CASOS = /\/(casos?|cases?|case-stud(?:y|ies)|clientes|customers|historias?-de-(?:clientes|exito))(?:[/?#]|$)/i;
const PAGINA_PRECIOS = /\/(precios?|pricing|prices|planes|plans|tarifas?)(?:[/?#]|$)/i;
const QUIENES = /nosotros|qui[eé]n(?:es)?[ -]som|about|acerca[ -]de|con[oó]cenos|nuestr[oa][ -](?:historia|equipo)|sobre[ -](?:m[ií]|nosotros)/i;
const ACCION = /\b(compra|comprar|reserva|reservar|agenda|agendar|pide|pedir|cotiza|cotizar|contacta|cont[aá]ctanos|escr[ií]benos|ll[aá]manos|hablemos|conversemos|mira c[oó]mo|ver (?:la )?demo|empieza|empezar|prueba|probar|suscr[ií]bete|reg[ií]strate|buy|shop|book|get started|contact|call|try|sign up|order)\b/i;
/** Pide permiso antes de medir: sin aceptar, el contador no se ve y no se puede decir que falte. */
const PIDE_PERMISO = /\b(acept\p{L}*|rechaz\p{L}*|accept|reject|configurar|permitir)\b.{0,40}\b(cookies|todas|todo|all|anal[ií]tic\p{L}*)\b/iu;
const CONTACTO = /^(tel:|mailto:|https?:\/\/(wa\.me|api\.whatsapp\.com|(www\.)?m\.me)\b)/i;
const GENERICO = /^(bienvenid[oa]s?|inicio|home|welcome|p[aá]gina principal|mi sitio|untitled)\b/i;

const si = (x: boolean, no: Veredicto = "mal"): Veredicto => (x ? "bien" : no);
/** ¿Enlaza a una página suya cuya dirección calza? */
const propia = (h: HechosWeb, re: RegExp) => h.enlaces.some((e) => URL.canParse(e.href) && new URL(e.href).host === new URL(h.url).host && re.test(new URL(e.href).pathname));
const cuantas = (t: string, re: RegExp) => t.match(re)?.length ?? 0;

export interface Extras {
  html: string;
  /** Lo que pesan sus fotos más grandes, en bytes. */
  pesos: { src: string; bytes: number }[];
  /** Su página de producto; null si no se encontró o no abrió. */
  producto: HechosWeb | null;
  ahora: Date;
}

const nombre = (src: string) => decodeURIComponent(src.split(/[?#]/)[0]!.split("/").pop() || src).slice(0, 60);
const mb = (b: number) => Math.round(b / 104_857.6) / 10;

function encuentran(h: HechosWeb, huella: Huella, html: string): Revision[] {
  const pide = h.botones.some((b) => PIDE_PERMISO.test(b.texto));
  const anuncios = huella.medicion.filter((m) => DE_ANUNCIOS.test(m));
  return [
    { id: "tituloGoogle", area: "encuentran", peso: 2, veredicto: !h.titulo || GENERICO.test(h.titulo) ? "mal" : si(h.titulo.length <= 65, "regular"), valores: { n: h.titulo.length }, pruebas: [h.titulo].filter(Boolean) },
    { id: "descripcionGoogle", area: "encuentran", peso: 2, veredicto: !h.descripcion ? "mal" : si(h.descripcion.length >= 50, "regular"), pruebas: [h.descripcion].filter(Boolean) },
    { id: "datosGoogle", area: "encuentran", peso: 1, veredicto: si(h.datos.length > 0) },
    { id: "alCompartir", area: "encuentran", peso: 1, veredicto: si(h.imagenCompartir) },
    { id: "medicion", area: "encuentran", peso: 2, veredicto: huella.medicion.length ? "bien" : pide ? "sinDatos" : "mal", pruebas: huella.medicion },
    ...(anuncios.length ? [{ id: "permisoAnuncios", area: "encuentran", peso: 1, veredicto: si(pide || ESPERA_PERMISO.test(html), "regular"), pruebas: anuncios } satisfies Revision] : []),
  ];
}

function carga(h: HechosWeb, x: Extras): Revision[] {
  const rotas = h.fotos.filter((f) => f.rota);
  const pesada = [...x.pesos].sort((a, b) => b.bytes - a.bytes)[0];
  return [
    { id: "candado", area: "carga", peso: 3, veredicto: si(h.url.startsWith("https:")) },
    { id: "celular", area: "carga", peso: 3, veredicto: si(h.viewport && h.desborde <= 4), valores: { n: h.desborde } },
    { id: "fotosPesadas", area: "carga", peso: 2, veredicto: !pesada ? "sinDatos" : pesada.bytes > 1_048_576 ? "mal" : si(pesada.bytes <= 409_600, "regular"), valores: { mb: pesada ? mb(pesada.bytes) : 0 }, pruebas: pesada && pesada.bytes > 409_600 ? [nombre(pesada.src)] : [] },
    { id: "fotosRotas", area: "carga", peso: 2, veredicto: !h.fotos.length ? "sinDatos" : si(!rotas.length), valores: { n: rotas.length }, pruebas: rotas.slice(0, 3).map((f) => nombre(f.src)) },
  ];
}

function entienden(h: HechosWeb, x: Extras): Revision[] {
  const h1 = h.h1[0] ?? "";
  const deNosotros = cuantas(h.texto, /\b(somos|nosotros|nuestr[oa]s?|contamos con|our|we)\b/gi);
  const deTi = cuantas(h.texto, /\b(t[uú]|tus|te|ti|usted|you|your)(?!\p{L})/giu);
  return [
    { id: "tituloPrincipal", area: "entienden", peso: 3, veredicto: !h1 || GENERICO.test(h1) ? "mal" : si(h1.length >= 12, "regular"), pruebas: [h1].filter(Boolean) },
    { id: "hablaDelCliente", area: "entienden", peso: 2, veredicto: deTi + deNosotros < 4 ? "sinDatos" : deTi >= deNosotros ? "bien" : deTi * 2 >= deNosotros ? "regular" : "mal", valores: { ti: deTi, nosotros: deNosotros } },
    { id: "precios", area: "entienden", peso: 2, veredicto: si(PRECIO.test(h.texto) || propia(h, PAGINA_PRECIOS) || !!x.producto && PRECIO.test(x.producto.texto)) },
    { id: "relleno", area: "entienden", peso: 2, veredicto: si(!/lorem ipsum|dolor sit amet/i.test(h.texto)) },
  ];
}

function confian(h: HechosWeb, x: Extras): Revision[] {
  const anios = [...h.texto.matchAll(/(?:©|copyright)[^\d]{0,20}((?:19|20)\d\d)(?:\s*[-–]\s*((?:19|20)\d\d))?/gi)].map((m) => Number(m[2] ?? m[1]));
  const anio = anios.length ? Math.max(...anios) : null;
  const enlaza = (re: RegExp) => h.enlaces.some((e) => re.test(e.texto) || re.test(e.href));
  return [
    { id: "opiniones", area: "confian", peso: 3, veredicto: si(OPINIONES.test(h.texto) || propia(h, CASOS) || h.datos.some((d) => /Review|AggregateRating/.test(d))) },
    { id: "alDia", area: "confian", peso: 2, veredicto: anio === null ? "sinDatos" : si(anio >= x.ahora.getFullYear() - 1), valores: { anio: String(anio ?? "") } },
    { id: "quienes", area: "confian", peso: 1, veredicto: si(enlaza(QUIENES)) },
    { id: "privacidad", area: "confian", peso: 1, veredicto: si(enlaza(/privacidad|privacy|aviso[ -]legal|t[eé]rminos|terms/i)) },
  ];
}

function contactan(h: HechosWeb): Revision[] {
  const contactos = h.enlaces.filter((e) => CONTACTO.test(e.href));
  const invita = [...h.enlaces, ...h.botones].filter((e) => e.arriba && ACCION.test(e.texto));
  const arriba = contactos.some((e) => e.arriba) || invita.length > 0;
  return [
    { id: "contactoArriba", area: "contactan", peso: 3, veredicto: si(arriba), pruebas: invita.slice(0, 2).map((i) => i.texto) },
    { id: "contactoTocable", area: "contactan", peso: 3, veredicto: contactos.length ? "bien" : si(h.formulario, "mal") },
    { id: "whatsapp", area: "contactan", peso: 1, veredicto: si(contactos.some((e) => /wa\.me|whatsapp/i.test(e.href)), "regular") },
  ];
}

function compran(h: HechosWeb, p: HechosWeb | null): Revision[] {
  const enFicha = (id: string, peso: number, v: (f: HechosWeb) => Veredicto, extra: Partial<Revision> = {}): Revision => ({ id, area: "compran", peso, veredicto: p ? v(p) : "sinDatos", ...extra });
  const grandes = p ? new Set(p.fotos.filter((f) => f.ancho >= 40).map((f) => nombre(f.src))).size : 0;
  return [
    enFicha("fichaPrecio", 3, (f) => si(PRECIO.test(f.texto))),
    enFicha("fichaBoton", 3, (f) => si(f.botones.some((b) => /carrito|cesta|bolsa|comprar|cart|bag|buy/i.test(b.texto)))),
    enFicha("fichaFotos", 2, () => (grandes >= 3 ? "bien" : grandes === 2 ? "regular" : "mal"), { valores: { n: grandes } }),
    enFicha("fichaEnvio", 2, (f) => si(/\b(env[ií]os?|entrega|llega|shipping|delivery)\b/i.test(f.texto))),
    enFicha("fichaDevolucion", 2, (f) => si(/devoluci[oó]n|devolver|cambios|returns?|refund/i.test(f.texto))),
    enFicha("fichaOpiniones", 2, (f) => si(OPINIONES.test(f.texto) || f.datos.includes("AggregateRating"))),
    enFicha("fichaGoogle", 1, (f) => si(f.datos.includes("Product"))),
    { id: "buscador", area: "compran", peso: 1, veredicto: si(h.buscador) },
  ];
}

/** Lo que se le pide a la página de un negocio y no a la pantalla de entrar de una aplicación. */
const DE_VENTA = new Set(["medicion", "hablaDelCliente", "precios", "opiniones", "quienes", "contactoArriba", "contactoTocable", "whatsapp"]);

export function revisarWeb(h: HechosWeb, x: Extras, huella = huellaDe(x.html, h)): Revision[] {
  if (h.pideClave && !huella.tienda) {
    const puerta: Revision = { id: "paginaPublica", area: "entienden", peso: 3, veredicto: h.texto.length >= 500 ? "bien" : "regular" };
    return [...encuentran(h, huella, x.html), ...carga(h, x), ...entienden(h, x), puerta, ...confian(h, x), ...contactan(h)]
      .map((r) => (DE_VENTA.has(r.id) ? { ...r, veredicto: "sinDatos", pruebas: [] } : r));
  }
  return [
    ...encuentran(h, huella, x.html), ...carga(h, x), ...entienden(h, x), ...confian(h, x), ...contactan(h),
    ...(huella.tienda ? compran(h, x.producto) : []),
  ];
}
