/**
 * De `web.json` al sitio. Puro (no toca disco): recibe cómo nombrar cada medio y cada letra, así sirve
 * para los archivos que se publican y para la vista previa de una sola página.
 */
import { esc } from "../invitaciones/compilar";
import { CATALOGO, ESTILOS } from "./catalogo";
import type { Web } from "./esquema";
import { hojaEstilos, SCRIPT } from "./estilos-css";
import { PINTORES, type Ctx } from "./secciones";

export interface Piezas {
  /** Las secciones, ya en HTML. */
  cuerpo: string;
  estilos: string;
  script: string;
  familias: string[];
}

export function compilar(web: Web, medio: Ctx["medio"] = (n) => `medios/${n}`): Piezas {
  const tema = ESTILOS[web.estilo.tema];
  const base: Ctx = { web, medio, enlaces: [] };
  // El menú enlaza sólo a lo que de verdad salió, así que se pinta al final.
  const pintadas = web.secciones.map((s) => ({ s, html: s.tipo === "menu" ? "" : PINTORES[s.tipo](s, base) }));
  const enlaces = pintadas
    .filter((p) => p.html && (p.s.tipo === "beneficios" || p.s.tipo === "preguntas"))
    .map((p) => ({ id: p.s.id, texto: p.s.datos.titulo || CATALOGO[p.s.tipo].nombre }));
  const cuerpo = pintadas.map((p) => (p.s.tipo === "menu" ? PINTORES.menu(p.s, { ...base, enlaces }) : p.html));
  const principal = pintadas.filter((p) => p.s.tipo !== "menu" && p.s.tipo !== "pie").map((p) => p.html);
  const menu = web.secciones[0]?.tipo === "menu" ? cuerpo[0]! : "";
  const pie = web.secciones.at(-1)?.tipo === "pie" ? cuerpo.at(-1)! : "";
  return {
    cuerpo: `<div id="arriba"></div>\n${menu}\n<main>\n${principal.filter(Boolean).join("\n")}\n</main>\n${pie}`,
    estilos: hojaEstilos(tema, web.negocio.color || undefined),
    script: SCRIPT,
    familias: [...new Set([tema.titulos, tema.texto])],
  };
}

/** La página completa. Con `incrustar`, estilos y script van dentro (vista previa). */
export function documento(web: Web, p: Piezas, incrustar?: { letrasCss: string }): string {
  const n = web.negocio;
  const descripcion = web.secciones.find((s) => s.tipo === "portada")?.datos.texto || n.descripcion || n.nombre;
  // El marcado comparte los mismos campos públicos que la cabecera.
  const titulo = n.ciudad ? `${n.nombre} · ${n.ciudad}` : n.nombre;
  const pagina = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: titulo,
    description: descripcion.slice(0, 160),
    inLanguage: n.idioma || "es",
  }).replaceAll("<", "\\u003c");
  const marca = web.estilo.movimiento === "suave" ? `"js","mueve"` : `"js"`;
  return `<!doctype html>
<html lang="${esc(n.idioma || "es")}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titulo)}</title>
<meta name="description" content="${esc(descripcion.slice(0, 160))}">
<script type="application/ld+json">${pagina}</script>
<script>document.documentElement.classList.add(${marca})</script>
${incrustar ? `<style>${incrustar.letrasCss}\n${p.estilos}</style>` : `<link rel="stylesheet" href="estilos.css">`}
</head>
<body>
${p.cuerpo}
${incrustar ? `<script>${p.script}</script>` : `<script src="web.js"></script>`}
</body>
</html>
`;
}
