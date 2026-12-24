import { contacto } from "./contacto-dimerso";
import { cierres, lectura } from "./lectura-dimerso";
import { secciones } from "./secciones-dimerso";
import { interiores } from "./interiores-dimerso";
import { precios, fondoInterior } from "./precios-dimerso";
import { accionesDimerso, estilosAcciones } from "./acciones-dimerso";
import { createRoot } from "react-dom/client";
import { NextIntlClientProvider } from "next-intl";
import DepthRail from "@/components/dive/DepthRail";
import Discoveries from "@/components/discover/Discoveries";
import FieldLog from "@/components/discover/FieldLog";
import Seabed from "@/components/footers/Seabed";
import pie from "@/components/footers/Footer2.module.css";
import es from "@/messages/es.json";
import en from "@/messages/en.json";
export { discover, CARD_EVENT } from "@/components/discover/discover";

export function iniciar(css) {
  const footer = document.querySelector("footer#gw-mxd-footer");
  const idioma = footer?.dataset.gwIdioma || (footer?.textContent.includes("Bitácora") ? "es" :
    footer?.textContent.includes("Field log") ? "en" : document.documentElement.lang.startsWith("en") ? "en" : "es");
  const estilo = document.createElement("style");
  // La plantilla de Geeper añade hasta 112 px por lado a cada sección.
  // El CSS original define su propio espaciado (incluidas las escenas fijas).
  estilo.textContent = `
    :where([data-gw-mar]) section {padding-block:0}
    :where([data-gw-mar]) a {color:inherit;text-decoration:none}
    :where([data-gw-mar]) :is(h1,h2,h3) {text-wrap:wrap}
  ` + css + estilosAcciones + `
    [data-gw-mar] {
      display:contents; --accent:#62a9f2; --signal-on-depth:#7db9f5; --focus:#7db9f5;
      --font-mono:"IBM Plex Mono",monospace; --font-display:"Funnel Display",sans-serif;
      --font-sans:"Funnel Sans",sans-serif; --text-secondary:rgba(237,240,246,.74);
      --text-muted:rgba(237,240,246,.58); --text-primary:#eef2fa;
      --page-gutter:clamp(16px,5vw,60px); --text-on-depth:#eef2fa;
      --text-on-depth-muted:rgba(237,240,246,.58); --text-on-depth-secondary:rgba(237,240,246,.74);
      --border-on-depth:rgba(214,226,255,.12); --radius-xs:6px; --ease-quiet:ease;
      --ease-out:cubic-bezier(.2,.8,.2,1); font:16px/1.5 var(--font-sans);
    }
    [data-gw-mar],#gw-header {--header-height:76px; --text-on-depth:#edf0f6; --page-gutter:30px}
    @media(min-width:768px){[data-gw-mar],#gw-header {--page-gutter:60px}}
    @media(min-width:1600px){[data-gw-mar],#gw-header {--page-gutter:90px}}
    :where([data-gw-mar]) :is(dd,dt,dl,fieldset,p,ul,li,legend) {margin:0;padding:0}
    :where([data-gw-mar]) :is(button,input) {font:inherit;color:inherit}
    [data-gw-mar] .visually-hidden {position:absolute;width:1px;height:1px;clip-path:inset(50%);overflow:hidden}
    html:has(#gw-mxd-page-content),body:has(#gw-mxd-page-content),#gw-mxd-page-content {overflow-x:clip}
    #gw-mxd-page-content section::before,#gw-mxd-page-content section::after {max-width:100%}
    [data-gw-mar] button:focus-visible {outline:2px solid var(--focus)}
    [data-gw-mar] {--dur-quick:160ms; --dur-base:300ms; --signal:#7db9f5; --font-hand:Caveat; color:var(--text-on-depth)}
    :where([data-gw-mar]) :is(h1,h2,h3,figure,blockquote,ol){margin:0;padding:0}
    /* Dejar libre el ancho del casco en la columna única del descenso. */
    @media(max-width:1023.98px) {
      [data-sub-descent][data-sub="live"] {--pad:calc(20px + clamp(54px,16vw,96px))}
    }
    [data-gw-mar] aside {text-align:left}
    [data-gw-mar] svg {display:block}
  `;
  document.head.append(estilo);
  document.documentElement.lang = idioma;
  accionesDimerso(idioma);
  function montar(elemento, anterior) {
    const host = document.createElement("div");
    host.dataset.gwMar = "";
    if (anterior) anterior.replaceWith(host);
    else document.body.append(host);
    createRoot(host).render(
      <NextIntlClientProvider locale={idioma} messages={idioma === "es" ? es : en} timeZone="America/Costa_Rica">
        {elemento}
      </NextIntlClientProvider>
    );
  }
  interiores(idioma === "es" ? es : en);
  contacto(idioma, montar);
  fondoInterior();
  precios(idioma, montar);
  lectura(idioma, montar);
  secciones(idioma, montar);
  montar(<Discoveries />);
  const stage = document.querySelector('[data-gw-dive="stage"]');
  const rail = stage?.querySelector("nav[aria-label='Profundidad'], nav[aria-label='Depth']");
  if (rail) {
    const secciones = Array.from(stage.querySelectorAll("section")).filter(sec => !sec.dataset.gwDive);
    const marcas = Array.from(rail.querySelectorAll("button span span")).filter(el => /^−[0-9]+ m/.test(el.textContent));
    if (marcas.length && marcas.length === secciones.length) {
      marcas.forEach((marca, i) => {
        const seccion = secciones[i];
        seccion.dataset.rail = marca.parentElement.firstChild.textContent.trim();
        if (i === marcas.length - 1) seccion.dataset.safety = "";
        const pasos = Array.from(seccion.querySelectorAll("span")).filter(el => /^−[0-9]+ m$/.test(el.textContent));
        if (pasos.length) {
          for (const paso of pasos) paso.parentElement.dataset.m = paso.textContent.match(/[0-9]+/)[0];
        } else seccion.dataset.m = marca.textContent.match(/[0-9]+/)[0];
      });
      montar(<DepthRail stage={{current:stage}} {...(idioma === "es" ? es : en).rail} />, rail);
    }
  }
  cierres((idioma === "es" ? es : en).surfacing, montar);
  if (!footer) return;
  // Las primeras réplicas conservaron la estructura pero no las clases originales.
  const [nieve, contenido, fondo, barra] = footer.children;
  const log = contenido?.firstElementChild?.lastElementChild;
  if (log?.querySelectorAll("button").length === 8) montar(<FieldLog />, log);
  if (barra && fondo?.querySelector("button")) montar(<Seabed />, fondo);
  if (nieve?.querySelector("i")) {
    nieve.className = pie.snow;
    for (const i of nieve.children) i.removeAttribute("class");
  }
  const hora = footer.querySelector("time");
  if (hora) {
    const formato = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Costa_Rica", hour: "2-digit", minute: "2-digit" });
    const actualizar = () => { hora.textContent = formato.format(new Date()); };
    actualizar();
    setInterval(actualizar, 30000);
  }
}
