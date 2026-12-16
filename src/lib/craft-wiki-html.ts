/**
 * Lee el HTML de craft.wiki (un sitio Starlight) y lo pasa a Markdown y a un índice compacto. Puro: lo usan
 * `scripts/craft-wiki.ts` y sus pruebas. Sin dependencias: el sitio es HTML generado y regular.
 */

export interface AppWiki {
  /** Carpeta en craft.wiki (`/apps/<slug>/`). */
  slug: string;
  nombre: string;
  /** Categoría de la wiki («Graphics and design», «Audio»…; «Guides» para las guías generales). */
  categoria: string;
  /** Lema de la portada («Image editor»). */
  lema: string;
  /** App de terceros (la mantiene otra gente, no ArtCraft). */
  terceros: boolean;
  /** Las páginas que lista la barra lateral, en su orden. */
  rutas: string[];
}

export interface SeccionIndice {
  titulo: string;
  /** La primera frase de la sección (hasta ~180 caracteres). */
  resumen: string;
}

export interface PaginaIndice {
  ruta: string;
  /** Archivo dentro de docs/craft-wiki/<slug>/. */
  archivo: string;
  titulo: string;
  resumen: string;
  secciones: SeccionIndice[];
}

const ENTIDADES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", mdash: "—", ndash: "–", hellip: "…", rsaquo: "›", lsaquo: "‹", times: "×", copy: "©", reg: "®", trade: "™" };

export function desescapar(t: string): string {
  return t.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const n = e[1]?.toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTIDADES[e.toLowerCase()] ?? m;
  });
}

const sinEtiquetas = (t: string) => desescapar(t.replace(/<[^>]+>/g, "")).replace(/\s+/g, " ").trim();

/** Las apps de la barra lateral de la portada, con su categoría y sus páginas. */
export function appsDeLaPortada(html: string): AppWiki[] {
  const lemas = new Map<string, { nombre: string; lema: string }>();
  for (const m of html.matchAll(/<a class="app-tile" href="\/apps\/([^/"]+)\/[^"]*"[^>]*aria-label="([^"]+)"/g)) {
    const [nombre, ...resto] = desescapar(m[2]!).split(":");
    lemas.set(m[1]!, { nombre: nombre!.trim(), lema: resto.join(":").trim() });
  }
  const apps: AppWiki[] = [];
  let categoria = "";
  let terceros = false;
  const marcas = /<p class="wiki-sidebar-(category|label)">([^<]*)<\/p>|<details class="wiki-app-group" data-name="[^"]*">([\s\S]*?)<\/details>/g;
  for (const m of html.matchAll(marcas)) {
    if (m[1]) {
      const texto = desescapar(m[2]!).trim();
      if (m[1] === "category") categoria = texto;
      else if (/third/i.test(texto)) {
        categoria = "Third-party";
        terceros = true;
      }
      else if (/guide/i.test(texto)) categoria = "Guides";
      else if (/official/i.test(texto)) terceros = false;
      continue;
    }
    const bloque = m[3]!;
    const rutas = [...new Set([...bloque.matchAll(/href="(\/apps\/[^"#?]+\/)"/g)].map((x) => x[1]!))];
    const slug = /^\/apps\/([^/]+)\//.exec(rutas[0] ?? "")?.[1];
    if (!slug || apps.some((a) => a.slug === slug)) continue;
    const resumen = /<summary>([\s\S]*?)<\/summary>/.exec(bloque)?.[1] ?? "";
    const nombre = lemas.get(slug)?.nombre || sinEtiquetas(resumen) || slug;
    apps.push({ slug, nombre, categoria: categoria || "Guides", lema: lemas.get(slug)?.lema ?? "", terceros, rutas });
  }
  return apps;
}

/** Los enlaces de una página a otras páginas de la misma app (para encontrar las que la barra no lista). */
export function enlacesDeApp(html: string, slug: string): string[] {
  const re = new RegExp(`href="(/apps/${slug.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/[^"#?]*)"`, "g");
  return [...new Set([...html.matchAll(re)].map((m) => (m[1]!.endsWith("/") ? m[1]! : `${m[1]}/`)))];
}

/** El cuerpo de la página (título + texto), sin barras, menús ni pie. */
export function contenidoPrincipal(html: string): string | null {
  const main = /<main\b[\s\S]*?<\/main>/.exec(html)?.[0];
  if (!main) return null;
  const titulo = /<h1\b[^>]*>[\s\S]*?<\/h1>/.exec(main)?.[0] ?? "";
  const i = main.indexOf('class="sl-markdown-content');
  if (i < 0) return main;
  // El contenido va de ese div hasta el pie de Starlight (anterior/siguiente, «editar»…).
  const desde = main.lastIndexOf("<div", i);
  const pie = main.search(/<footer\b|class="pagination-links/);
  return titulo + main.slice(desde, pie > desde ? pie : undefined);
}

function tabla(html: string): string {
  const filas = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map((f) =>
    [...f[1]!.matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/g)].map((c) => sinEtiquetas(enLinea(c[1]!)).replace(/\|/g, "\\|")),
  );
  if (!filas.length) return "";
  const ancho = Math.max(...filas.map((f) => f.length));
  const linea = (f: string[]) => `| ${Array.from({ length: ancho }, (_, k) => f[k] ?? "").join(" | ")} |`;
  return ["", linea(filas[0]!), `|${" --- |".repeat(ancho)}`, ...filas.slice(1).map(linea), ""].join("\n");
}

/** Formato dentro de una línea: negrita, código, teclas y enlaces externos. */
function enLinea(h: string): string {
  return h
    .replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/g, "**$2**")
    .replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/g, "*$2*")
    .replace(/<(code|kbd)\b[^>]*>([\s\S]*?)<\/\1>/g, "`$2`")
    .replace(/<a\b[^>]*href="(https?:\/\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/g, "[$2]($1)")
    .replace(/<a\b[^>]*href="(\/[^"]*)"[^>]*>([\s\S]*?)<\/a>/g, "[$2](https://craft.wiki$1)");
}

/** Convierte el cuerpo de una página a Markdown. Devuelve el título por separado. */
export function aMarkdown(html: string): { titulo: string; markdown: string } {
  let h = html
    .replace(/<(script|style|svg|template|noscript|button|picture|figcaption)\b[\s\S]*?<\/\1>/g, "")
    .replace(/<link\b[^>]*>/g, "")
    .replace(/<p class="starlight-aside__title"[\s\S]*?<\/p>/g, "")
    .replace(/<img\b[^>]*>/g, "")
    .replace(/<span class="sr-only"[^>]*>[\s\S]*?<\/span>/g, "")
    .replace(/<!--[\s\S]*?-->/g, "");
  const titulo = sinEtiquetas(/<h1\b[^>]*>([\s\S]*?)<\/h1>/.exec(h)?.[1] ?? "");
  h = h.replace(/<h1\b[^>]*>[\s\S]*?<\/h1>/, "");
  // Bloques de código antes que nada (su texto no se toca).
  const codigos: string[] = [];
  h = h.replace(/<pre\b[^>]*>([\s\S]*?)<\/pre>/g, (_, c: string) => {
    // Expressive Code: una línea por `<div class="ec-line">`.
    const texto = desescapar(c.replace(/<div class="ec-line[^"]*">/g, "\n").replace(/<[^>]+>/g, "")).replace(/^\n/, "");
    codigos.push("\n```\n" + texto.replace(/\n+$/, "") + "\n```\n");
    return `\u0000${codigos.length - 1}\u0000`;
  });
  h = h.replace(/<table\b[\s\S]*?<\/table>/g, (t) => {
    codigos.push(tabla(t));
    return `\u0000${codigos.length - 1}\u0000`;
  });
  h = enLinea(h)
    .replace(/<h([2-6])\b[^>]*>([\s\S]*?)<\/h\1>/g, (_, n: string, t: string) => `\n\n${"#".repeat(Number(n))} ${sinEtiquetas(t)}\n\n`)
    .replace(/<aside\b[^>]*aria-label="([^"]*)"[^>]*>/g, "\n\n> **$1:** ")
    .replace(/<\/aside>/g, "\n\n")
    .replace(/<ol\b[^>]*>([\s\S]*?)<\/ol>/g, (_, c: string) => {
      let n = 0;
      return "\n" + c.replace(/<li\b[^>]*>/g, () => `\n${++n}. `) + "\n";
    })
    .replace(/<li\b[^>]*>/g, "\n- ")
    .replace(/<br\s*\/?>/g, "\n")
    .replace(/<\/(p|div|ul|ol|section|details|summary|dl|dt|dd)>/g, "\n\n")
    .replace(/<[^>]+>/g, "");
  const markdown = desescapar(h)
    .replace(/\u0000(\d+)\u0000/g, (_, i: string) => codigos[Number(i)]!)
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").replace(/^ (?=\S)/, "").trimEnd())
    .join("\n")
    .replace(/^(- |\d+\. )\n+/gm, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { titulo, markdown };
}

const primeraFrase = (t: string, max = 180) => {
  const limpio = t.replace(/\*\*|`|\[([^\]]+)\]\([^)]+\)/g, (m, x: string | undefined) => x ?? "").replace(/\s+/g, " ").trim();
  const frase = /^.+?[.!?](\s|$)/.exec(limpio)?.[0].trim() ?? limpio;
  return frase.length > max ? `${frase.slice(0, max - 1).trimEnd()}…` : frase;
};

/** El primer párrafo de texto de un trozo de Markdown (sin tablas, listas ni código). */
function primerParrafo(md: string): string {
  for (const p of md.split(/\n{2,}/)) {
    const t = p.trim();
    if (t && !/^(#|\||```|- |\d+\. |>)/.test(t)) return t;
  }
  return "";
}

/** Índice de una página: su resumen y, por cada sección (##), el título y la primera frase. */
export function indiceDePagina(p: { ruta: string; archivo: string; titulo: string; markdown: string }): PaginaIndice {
  const partes = p.markdown.split(/^## /m);
  const secciones: SeccionIndice[] = partes.slice(1).map((s) => {
    const [titulo = "", ...cuerpo] = s.split("\n");
    const texto = cuerpo.join("\n");
    const parrafo = primerParrafo(texto) || /^- (.+)$/m.exec(texto)?.[1] || "";
    return { titulo: titulo.trim(), resumen: primeraFrase(parrafo) };
  });
  return { ruta: p.ruta, archivo: p.archivo, titulo: p.titulo, resumen: primeraFrase(primerParrafo(partes[0] ?? ""), 240), secciones };
}
