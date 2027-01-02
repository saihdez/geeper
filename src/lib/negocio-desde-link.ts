/**
 * «Tu negocio» a partir de un link: una página web o un repositorio público de GitHub. Saca lo que se
 * pueda (nombre, tipo, color, logo, redes, ciudad, idioma, WhatsApp) para llenar el formulario; la
 * persona lo revisa y guarda. Sin IA: sólo lo que la página o el repositorio dicen (no usa la tarjeta).
 * Lo que no se encuentra no se inventa.
 */
import { traer } from "./anuncios/marca";
import { leerYGuardarMarca, normalizarUrl } from "./marca-web";
import type { IdPreset } from "./perfil";

export interface NegocioDesdeLink {
  nombre?: string;
  /** Cómo se describe la página. */
  descripcion?: string;
  preset?: IdPreset;
  enlace: string;
  idioma?: "es" | "en" | "pt";
  ciudad?: string;
  color?: string;
  /** Ruta del logo dentro de los datos de Geeper (como la de `leerYGuardarMarca`). */
  logo?: string;
  /** La letra de la página (la más parecida si no es de Google Fonts). */
  letras?: { titulos: string; texto: string };
  /** Ids de ubicación de Anuncios. */
  redes: string[];
  whatsapp?: string;
  /** Lo que la persona tiene que saber (algo no se pudo leer). */
  avisos: string[];
}

export interface Repo {
  dueno: string;
  nombre: string;
}

/** «github.com/dueño/repo» (con o sin https, .git o subcarpetas); null si es otra cosa. */
export function repoDeGithub(url: string): Repo | null {
  const m = new URL(url).pathname.match(/^\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:\/|$)/);
  const host = new URL(url).hostname.replace(/^www\./, "");
  return host === "github.com" && m ? { dueno: m[1]!, nombre: m[2]! } : null;
}

/** «mi-super_app» → «Mi Super App». */
export function nombreDeRepo(n: string): string {
  return n.split(/[-_.]+/).filter(Boolean).map((p) => p[0]!.toUpperCase() + p.slice(1)).join(" ").slice(0, 80);
}

const RUBROS: [IdPreset, RegExp][] = [
  ["restaurante", /restaurante?|cafeter[ií]a|pizzer[ií]a|panader[ií]a|pasteler[ií]a|\bmen[uú]\b|comida|bakery|coffee shop|\bsoda\b|marisquer[ií]a/gi],
  ["belleza", /sal[oó]n de belleza|barber[ií]a|barbershop|peluquer[ií]a|\bspa\b|est[eé]tica|u[ñn]as|maquillaje|masajes?|hair salon/gi],
  ["eventos", /\bbodas?\b|quincea[ñn]|\bxv\b|fiestas?\b|decoraci[oó]n de eventos|catering|wedding|organizaci[oó]n de eventos/gi],
  ["tecnologia", /software|\bapp\b|\bsaas\b|\bapi\b|plataforma digital|desarrollo web|open[- ]source|developer|tecnolog[ií]a/gi],
  ["tienda", /tienda|carrito|env[ií]os?|comprar|cat[aá]logo|add to cart|\bshop\b|ofertas|boutique|ferreter[ií]a/gi],
  ["creador", /podcast|youtuber|creador de contenido|streamer|suscr[ií]bete|mis videos|content creator/gi],
  ["organizacion", /\biglesia\b|parroquia|fundaci[oó]n|asociaci[oó]n|voluntari|sin fines de lucro|\bdonar\b|\bescuela\b|\bcolegio\b|nonprofit|\bcharity\b/gi],
  ["servicios", /servicios|consultor[ií]a|cotizaci[oó]n|abogad|contador|cl[ií]nica|asesor[ií]a|mantenimiento|agencia/gi],
];

const TIPOS_JSONLD: [IdPreset, RegExp][] = [
  ["restaurante", /Restaurant|Bakery|CafeOrCoffeeShop|FoodEstablishment|BarOrPub/],
  ["belleza", /BeautySalon|HairSalon|NailSalon|DaySpa|HealthAndBeautyBusiness/],
  ["tienda", /Store|OnlineStore/],
  ["tecnologia", /SoftwareApplication|WebApplication|MobileApplication/],
  ["organizacion", /NGO|School|CollegeOrUniversity|PlaceOfWorship|Church/],
  ["servicios", /ProfessionalService|LegalService|AccountingService|Dentist|MedicalBusiness|AutoRepair/],
];

/** El tipo de negocio que más suena en el texto; undefined si no hay señales claras (se pregunta). */
export function adivinarPreset(texto: string, tiposJsonLd = ""): IdPreset | undefined {
  const declarado = TIPOS_JSONLD.find(([, re]) => re.test(tiposJsonLd));
  if (declarado) return declarado[0];
  const puntos = RUBROS.map(([id, re]) => [id, texto.match(re)?.length ?? 0] as const).sort((a, b) => b[1] - a[1]);
  const [primero, segundo] = puntos;
  // Una sola mención o un empate no alcanzan: mejor preguntar que adivinar mal.
  return primero && primero[1] >= 2 && primero[1] > (segundo?.[1] ?? 0) ? primero[0] : undefined;
}

const REDES: [string, RegExp][] = [
  ["instagram-reels", /instagram\.com\/(?!p\/|reel\/|share)[\w.]{2,}/i],
  ["tiktok-infeed", /tiktok\.com\/@[\w.]{2,}/i],
  ["facebook-reels", /facebook\.com\/(?!sharer|share|plugins|tr\b|dialog)[\w.-]{3,}/i],
  ["youtube-shorts", /youtube\.com\/(?:@|channel\/|c\/|user\/)[\w.-]{2,}/i],
  ["linkedin-video", /linkedin\.com\/(?:company|in)\/[\w%-]{2,}/i],
];

/** Los datos de negocios que la página declara para buscadores (JSON-LD), aplanados. */
function jsonLd(html: string): Record<string, unknown>[] {
  const nodos: Record<string, unknown>[] = [];
  const bajar = (v: unknown, hondo: number) => {
    if (hondo > 4 || !v || typeof v !== "object") return;
    if (Array.isArray(v)) return v.forEach((x) => bajar(x, hondo + 1));
    nodos.push(v as Record<string, unknown>);
    Object.values(v).forEach((x) => bajar(x, hondo + 1));
  };
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      bajar(JSON.parse(m[1]!), 0);
    } catch {
      /* un bloque mal escrito no cuenta */
    }
  }
  return nodos;
}

/** Lo que dice el HTML de una página (función pura). */
export function pistasDeHtml(html: string) {
  const nodos = jsonLd(html);
  const cadena = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
  const tipos = nodos.flatMap((n) => [n["@type"]].flat()).filter((t) => typeof t === "string").join(" ");
  const negocio = nodos.find((n) => /Organization|Business|Restaurant|Store|Salon|Service|Spa|Bakery/.test(String(n["@type"])));
  const lang = html.match(/<html[^>]+lang=["']?(es|en|pt)/i)?.[1]?.toLowerCase() as "es" | "en" | "pt" | undefined;
  const numero = html.match(/(?:wa\.me\/|api\.whatsapp\.com\/send\/?\?(?:[^"'\s>]*&(?:amp;)?)?phone=)\+?(\d{8,15})/i)?.[1];
  const texto = html
    .replace(/<(script|style|svg|noscript)\b[\s\S]*?<\/\1>/gi, " ")
    // El título y la descripción pesan: dicen de qué es el negocio.
    .replace(/<meta[^>]+content=["']([^"']*)["'][^>]*>/gi, " $1 ")
    .replace(/<[^>]*>/g, " ")
    .slice(0, 40_000);
  return {
    nombre: cadena(negocio?.name)?.slice(0, 80),
    ciudad: cadena(nodos.find((n) => n.addressLocality)?.addressLocality)?.slice(0, 80),
    idioma: lang,
    whatsapp: numero ? `+${numero}` : undefined,
    redes: REDES.filter(([, re]) => re.test(html)).map(([id]) => id),
    tipos,
    texto,
  };
}

const UTILES = /contact|cont[aá]ct|nosotros|qui[eé]nes|sobre-|about|ubicaci|visit|d[oó]nde|encu[eé]ntranos|sucursal|location/i;

/** Las páginas del mismo sitio donde suelen estar el WhatsApp, la ciudad y las redes (función pura). Hasta tres. */
export function paginasUtiles(html: string, base: string): string[] {
  const origen = new URL(base);
  const sitio = (u: URL) => u.host.replace(/^www\./, "");
  const vistas = new Set<string>();
  for (const m of html.matchAll(/<a\b[^>]*?\shref=["']([^"'#]+)[^"']*["'][^>]*>([\s\S]{0,300}?)<\/a>/gi)) {
    const href = m[1]!.replaceAll("&amp;", "&");
    if (!URL.canParse(href, base)) continue;
    const u = new URL(href, base);
    if (!/^https?:$/.test(u.protocol) || sitio(u) !== sitio(origen) || u.pathname === origen.pathname) continue;
    if (UTILES.test(decodificar(u.pathname)) || UTILES.test(m[2]!.replace(/<[^>]*>/g, " "))) vistas.add(u.href);
  }
  return [...vistas].slice(0, 3);
}

function decodificar(ruta: string): string {
  try {
    return decodeURIComponent(ruta);
  } catch {
    return ruta;
  }
}

/** Las pistas de la portada y, si falta algo, las de Contacto o Nosotros. Manda lo que dice la portada. */
async function pistasDelSitio(url: string) {
  const html = await traer(url, 2_000_000).then((p) => p.texto, () => "");
  const portada = pistasDeHtml(html);
  if (portada.whatsapp && portada.ciudad && portada.redes.length) return portada;
  const otras = await Promise.all(paginasUtiles(html, url).map((u) => traer(u, 2_000_000).then((p) => pistasDeHtml(p.texto), () => null)));
  return otras.reduce<typeof portada>((suma, p) => (p ? {
    ...suma,
    nombre: suma.nombre ?? p.nombre,
    ciudad: suma.ciudad ?? p.ciudad,
    whatsapp: suma.whatsapp ?? p.whatsapp,
    redes: suma.redes.length ? suma.redes : p.redes,
  } : suma), portada);
}

async function leerPagina(url: string, signal?: AbortSignal): Promise<NegocioDesdeLink> {
  const { lectura, logo } = await leerYGuardarMarca(url, signal);
  // El HTML aparte: redes, WhatsApp y ciudad no salen de la lectura de marca.
  const pistas = await pistasDelSitio(lectura.url);
  return {
    nombre: pistas.nombre ?? (lectura.marca.nombre || undefined),
    preset: adivinarPreset([lectura.titulo, lectura.descripcion, lectura.h1, pistas.texto].join(" "), pistas.tipos),
    descripcion: lectura.descripcion || undefined,
    enlace: url,
    idioma: pistas.idioma,
    ciudad: pistas.ciudad,
    color: lectura.marca.roles.acento1 ?? undefined,
    logo: logo?.ruta,
    letras: { titulos: lectura.marca.tipografia.titulos.fuente, texto: lectura.marca.tipografia.texto.fuente },
    redes: pistas.redes,
    whatsapp: pistas.whatsapp,
    avisos: lectura.avisos,
  };
}

async function github(ruta: string, accept: string, signal?: AbortSignal): Promise<Response> {
  return fetch(`https://api.github.com/repos/${ruta}`, {
    headers: { accept, "user-agent": "Geeper" },
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(10_000)]) : AbortSignal.timeout(10_000),
  });
}

async function leerRepo(repo: Repo, signal?: AbortSignal): Promise<NegocioDesdeLink> {
  const ruta = `${repo.dueno}/${repo.nombre}`;
  const r = await github(ruta, "application/vnd.github+json", signal);
  if (r.status === 404) throw new Error("No encontramos ese repositorio. Sólo podemos leer repositorios públicos.");
  if (r.status === 403 || r.status === 429) throw new Error("GitHub pide esperar un rato antes de leer más repositorios. Prueba en una hora o pega el link de tu página web.");
  if (!r.ok) throw new Error(`GitHub no respondió (${r.status}). Prueba otra vez.`);
  const datos = (await r.json()) as { name: string; description: string | null; homepage: string | null; topics?: string[] };
  const readme = await github(`${ruta}/readme`, "application/vnd.github.raw+json", signal).then((x) => (x.ok ? x.text() : ""), () => "");
  const delReadme = pistasDeHtml(readme.slice(0, 200_000));

  const avisos: string[] = [];
  let web: NegocioDesdeLink | null = null;
  if (datos.homepage?.trim()) {
    try {
      web = await leerPagina(normalizarUrl(datos.homepage), signal);
    } catch {
      avisos.push("El repositorio tiene una página, pero no pudimos abrirla.");
    }
  }
  if (!web) avisos.push("Un repositorio no trae color ni logo. Si tienes página web, pega ese link.");
  return {
    ...web,
    nombre: nombreDeRepo(datos.name),
    // Un repositorio es software, salvo que su página diga con claridad otra cosa.
    preset: web?.preset ?? "tecnologia",
    enlace: web?.enlace ?? `https://github.com/${ruta}`,
    redes: [...new Set([...(web?.redes ?? []), ...delReadme.redes])],
    whatsapp: web?.whatsapp ?? delReadme.whatsapp,
    avisos: [...avisos, ...(web?.avisos ?? [])],
  };
}

export async function negocioDesdeLink(link: string, signal?: AbortSignal): Promise<NegocioDesdeLink> {
  const url = normalizarUrl(link);
  const repo = repoDeGithub(url);
  return repo ? leerRepo(repo, signal) : leerPagina(url, signal);
}
