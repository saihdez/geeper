/**
 * De `web.json` al sitio. Puro (no toca disco): recibe cómo nombrar cada medio y cada letra, así sirve
 * para los archivos que se publican y para la vista previa de una sola página.
 */
import { esc } from "../invitaciones/compilar";
import { CATALOGO, temaDe } from "./catalogo";
import type { IdTipo, Seccion, Web } from "./esquema";
import { scriptEfectos, tituloPorPalabras } from "./efectos";
import { hojaEstilos, SCRIPT } from "./estilos-css";
import { PINTORES, type Ctx } from "./secciones";

export interface Piezas {
  /** Las secciones, ya en HTML. */
  cuerpo: string;
  estilos: string;
  script: string;
  familias: string[];
}

const EN_MENU: Partial<Record<IdTipo, string>> = { beneficios: "Qué hacemos", pasos: "Cómo funciona", muestra: "", detalle: "Qué incluye", precios: "Precios", opiniones: "Opiniones", equipo: "Equipo", galeria: "Fotos", preguntas: "Preguntas", lugar: "Dónde estamos" };

/** Los enlaces del menú: pocos y cortos. Un título largo se cambia por el nombre de su tipo. */
export function enlacesMenu(secciones: Seccion[]): Ctx["enlaces"] {
  const vistos = new Set<string>();
  return secciones.flatMap((s) => {
    const deTipo = EN_MENU[s.tipo];
    if (deTipo === undefined) return [];
    const titulo = (s.datos.titulo ?? "").replace(/\.$/, "");
    const texto = s.tipo === "precios" ? deTipo : titulo && titulo.length <= 24 ? titulo : deTipo;
    if (!texto || vistos.has(texto)) return [];
    vistos.add(texto);
    return [{ id: s.id, texto }];
  }).slice(0, 5);
}

/** Cada sección con su fondo: el suyo o, si no tiene, uno sí y uno no. */
function conFondo(secciones: Seccion[]): Seccion[] {
  const medio = secciones.filter((s) => !CATALOGO[s.tipo].fija);
  return secciones.map((s) => (s.fondo || CATALOGO[s.tipo].fija ? s : { ...s, fondo: s.tipo === "llamado" ? "oscura" : medio.indexOf(s) % 2 ? "alterna" : "base" }));
}

export function compilar(web: Web, medio: Ctx["medio"] = (n) => `medios/${n}`): Piezas {
  const tema = temaDe(web);
  const secciones = conFondo(web.secciones);
  const base: Ctx = { web, medio, enlaces: [] };
  // «Conoce más» baja a la primera sección que de verdad sale: una sin puntos no se pinta.
  base.siguiente = secciones.find((s) => s.tipo !== "portada" && !CATALOGO[s.tipo].fija && PINTORES[s.tipo](s, base))?.id;
  // El menú enlaza sólo a lo que de verdad salió, así que se pinta al final.
  const pintadas = secciones.map((s) => ({ s, html: s.tipo === "menu" ? "" : PINTORES[s.tipo](s, base) }));
  const enlaces = enlacesMenu(pintadas.filter((p) => p.html).map((p) => p.s));
  const cuerpo = pintadas.map((p) => (p.s.tipo === "menu" ? PINTORES.menu(p.s, { ...base, enlaces }) : p.s.tipo === "pie" ? PINTORES.pie(p.s, { ...base, enlaces }) : p.html));
  const principal = pintadas.filter((p) => p.s.tipo !== "menu" && p.s.tipo !== "pie").map((p) => p.html);
  const menu = web.secciones[0]?.tipo === "menu" ? cuerpo[0]! : "";
  const pie = web.secciones.at(-1)?.tipo === "pie" ? cuerpo.at(-1)! : "";
  const todo = `<div id="arriba"></div>\n${menu}\n<main>\n${principal.filter(Boolean).join("\n")}\n</main>\n${pie}`;
  return {
    cuerpo: todo,
    estilos: hojaEstilos(tema, web.negocio.color || undefined),
    script: SCRIPT + scriptEfectos(todo),
    familias: [...new Set([tema.titulos, tema.texto])],
  };
}

/** La página completa. Con `incrustar`, estilos y script van dentro (vista previa). */
export function documento(web: Web, p: Piezas, incrustar?: { letrasCss: string }): string {
  const n = web.negocio;
  // Una réplica multilingüe conserva el idioma de cada página incluso sin JavaScript.
  const idioma = /<footer\b[^>]* data-gw-idioma="(es|en)"/.exec(p.cuerpo)?.[1] || n.idioma || "es";
  const descripcion = web.secciones.find((s) => s.tipo === "portada")?.datos.texto || n.descripcion || n.nombre;
  // El marcado comparte los mismos campos públicos que la cabecera.
  const titulo = n.ciudad ? `${n.nombre} · ${n.ciudad}` : n.nombre;
  // Con ciudad es un lugar al que se va; sin ella no se afirma. El teléfono y el correo no van: son para personas.
  const negocio = {
    "@type": n.ciudad ? "LocalBusiness" : "Organization",
    name: n.nombre,
    ...(n.descripcion && { description: n.descripcion }),
    ...(n.ciudad && { address: { "@type": "PostalAddress", addressLocality: n.ciudad } }),
    ...(n.enlace && /^https?:\/\//.test(n.enlace) && { sameAs: [n.enlace] }),
  };
  const pagina = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: titulo,
    description: descripcion.slice(0, 160),
    inLanguage: idioma,
    about: negocio,
  }).replaceAll("<", "\\u003c");
  const marca = { suave: `"js","mueve"`, vivo: `"js","mueve","vivo"`, profundo: `"js","mueve","hondo"`, ninguno: `"js"` }[web.estilo.movimiento];
  return `<!doctype html>
<html lang="${esc(idioma)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(titulo)}</title>
<meta name="description" content="${esc(descripcion.slice(0, 160))}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="${esc(descripcion.slice(0, 160))}">
<script type="application/ld+json">${pagina}</script>
<script>document.documentElement.classList.add(${marca})</script>
${incrustar ? `<style>${incrustar.letrasCss}\n${p.estilos}</style>` : `<link rel="stylesheet" href="estilos.css">`}
</head>
<body>
${web.estilo.movimiento === "vivo" ? tituloPorPalabras(p.cuerpo) : p.cuerpo}
${incrustar ? `<script>${p.script}</script>` : `<script src="web.js"></script>`}
</body>
</html>
`;
}
