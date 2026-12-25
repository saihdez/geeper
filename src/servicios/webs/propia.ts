import { admiteOceano, marcarOceano } from "./oceano";
import type { Browser, Page, Route } from "playwright-core";
import { asegurarPublica } from "@/lib/anuncios/marca";
import { esc } from "@/lib/invitaciones/compilar";
import { rutaChrome } from "@/lib/navegador";
import { Diseno } from "@/lib/webs/diseno";
import { cargarVideos, grabarDemo, grabarFondo, grabarLienzos, leerPestanas, type Movimiento } from "./movimiento";
import { RecursosWeb } from "./medios";

const propiedades = ("display visibility pointer-events clip-path position top right bottom left z-index box-sizing width height min-width min-height max-width max-height aspect-ratio " +
  "margin-top margin-right margin-bottom margin-left padding-top padding-right padding-bottom padding-left overflow-x overflow-y " +
  "flex-direction flex-wrap flex-grow flex-shrink flex-basis justify-content justify-items justify-self align-items align-self align-content order row-gap column-gap " +
  "grid-template-columns grid-template-rows grid-template-areas grid-auto-columns grid-auto-rows grid-auto-flow grid-column-start grid-column-end grid-row-start grid-row-end " +
  "color font-family font-size font-weight font-style writing-mode text-wrap-style font-variant-numeric font-kerning font-feature-settings line-height letter-spacing text-align text-transform text-decoration-line white-space " +
  "list-style-type vertical-align background-color background-image background-size background-position background-repeat " +
  "border-top border-right border-bottom border-left border-radius column-count column-width break-inside text-shadow text-overflow overflow-wrap -webkit-line-clamp -webkit-box-orient box-shadow object-fit object-position opacity transform transform-origin transition-duration transition-property transition-delay transition-timing-function").split(" ");

const propiedadesSalida = [...propiedades, "cursor", "text-decoration-color", "text-decoration-style", "text-decoration-thickness", "text-underline-offset", "text-decoration-skip-ink"];

// Se ejecuta en la pestaña aislada. Conserva el árbol visible y las medidas, nunca el HTML, los scripts o los formularios originales.
// Va entera al navegador: sus piezas son métodos porque una función con nombre llevaría un ayudante del compilador que allí no existe.
async function observar({ props, primera }: { props: string[]; primera: boolean }) {
  type Elemento = Element & { computedStyleMap?: () => { get: (p: string) => unknown } };
  const leer = {
    letras() {
      const fuentes: { familia: string; peso: string; estilo: string; rango: string; url: string }[] = [];
      for (const hoja of document.styleSheets) {
        try {
          for (const regla of hoja.cssRules) if (regla instanceof CSSFontFaceRule) {
            const s = regla.style;
            const src = /url\(["']?([^"')]+)/.exec(s.getPropertyValue("src"))?.[1];
            if (src) fuentes.push({ familia: s.fontFamily, peso: s.fontWeight, estilo: s.fontStyle, rango: s.getPropertyValue("unicode-range"), url: new URL(src, hoja.href || location.href).href });
          }
        } catch { /* Las hojas de otro origen pueden ser opacas. */ }
      }
      return fuentes;
    },
    sobra(e: Element, tag: string, c: CSSStyleDeclaration) {
      return /^(script|style|noscript|link|template|iframe|object|embed|input|textarea|select|audio|source|track|meta)$/.test(tag)
        || (e.matches('[aria-label="Sonido" i],[aria-label="Sound" i]') && e.querySelector("button") && e.querySelector("p"))
        || e.matches('[role="dialog"],[role="alertdialog"],dialog') || (c.position === "fixed" && /cookie|consent/i.test(e.id + " " + e.className));
    },
    medidas(e: Element, c: CSSStyleDeclaration) {
      const mapa = (e as Elemento).computedStyleMap?.();
      const estilos: Record<string, string> = {};
      for (const p of props) {
        const relativo = /^(width|height|max-|min-|top$|left$|right$|bottom$|margin-|padding-|grid-template|flex-basis|aspect-ratio)/.test(p);
        const valor = relativo && mapa && p !== "grid-template-areas" ? String(mapa.get(p)) : c.getPropertyValue(p);
        if (valor && valor !== "undefined") estilos[p] = valor;
      }
      return estilos;
    },
    estilos(e: Element, tag: string, c: CSSStyleDeclaration, r: DOMRect, visual: boolean) {
      const estilos = leer.medidas(e, c);
      if (c.textDecorationLine !== "none") {
        for (const p of ["text-decoration-color", "text-decoration-style", "text-decoration-thickness", "text-underline-offset", "text-decoration-skip-ink"]) {
          estilos[p] = c.getPropertyValue(p);
        }
      }
      if (c.cursor === "pointer") estilos.cursor = "pointer";
      // Tras el barrido de carga diferida, una cabecera que se esconde al bajar
      // puede seguir desplazada fuera de la pantalla aunque ya estemos arriba.
      if (tag === "header" && c.position === "fixed" && r.height && r.bottom <= 1 && e.querySelector("nav")) {
        estilos.transform = "none";
      }
      // Chromium expone flow-root al consultar un -webkit-box con líneas limitadas.
      if (c.webkitLineClamp !== "none" && c.webkitBoxOrient === "vertical") estilos.display = "-webkit-box";
      if (visual) {
        if (estilos.width === "auto" && r.width) estilos.width = r.width + "px";
        if (estilos.height === "auto" && r.height) estilos.height = r.height + "px";
      }
      return estilos;
    },
    // Los marcadores generados ocupan una celda real de la cuadrícula.
    adornos(e: Element, r: DOMRect) {
      const adornos = [];
      for (const lado of ["before", "after"]) {
        const a = getComputedStyle(e, "::" + lado);
        if (a.content === "none" || a.content === "normal" || a.display === "none") continue;
        const valores: Record<string,string> = {};
        for (const p of ["content","display","position","top","right","bottom","left","width","height","margin","border","border-radius","color","background-color","background-image","transform","opacity","z-index","box-shadow","font-size","line-height","font-weight"]) valores[p] = a.getPropertyValue(p);
        if (a.position === "absolute" && a.left === "0px" && a.right === "0px" && Math.abs(parseFloat(a.width) - r.width) < 1) {
          valores.width = "100%";
        }
        adornos.push({ lado, valores });
      }
      return adornos;
    },
    fuente(e: Element) {
      if (e instanceof HTMLImageElement) return e.currentSrc || e.src;
      return e instanceof HTMLVideoElement ? e.poster : e.getAttribute("src") || "";
    },
    lienzo(r: DOMRect) {
      const lienzo = document.createElement("canvas");
      lienzo.width = Math.ceil(r.width * 2);
      lienzo.height = Math.ceil(r.height * 2);
      return lienzo;
    },
    async icono(e: Element, src: string, c: CSSStyleDeclaration, r: DOMRect) {
      if (!r.width || !r.height || r.width * r.height >= 160000) return "";
      if (e instanceof HTMLImageElement && /\.svg(?:[?#]|$)/i.test(src)) {
        try {
          await e.decode();
          const lienzo = leer.lienzo(r);
          lienzo.getContext("2d")!.drawImage(e, 0, 0, lienzo.width, lienzo.height);
          return lienzo.toDataURL();
        } catch { /* Si el SVG es de otro origen se intentará una captura. */ }
      }
      if (e instanceof SVGSVGElement) {
        const copia = e.cloneNode(true) as SVGSVGElement;
        copia.setAttribute("width", String(r.width * 2));
        copia.setAttribute("height", String(r.height * 2));
        copia.style.color = c.color;
        copia.style.fill = c.fill;
        copia.style.stroke = c.stroke;
        const img = new Image();
        img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(new XMLSerializer().serializeToString(copia));
        try {
          await img.decode();
          const lienzo = leer.lienzo(r);
          lienzo.getContext("2d")!.drawImage(img, 0, 0);
          return lienzo.toDataURL();
        } catch { /* Se intenta con la captura de pantalla. */ }
      }
      return "";
    },
    video(e: Element) {
      return e instanceof HTMLVideoElement ? {
        urls: [...new Set([e.currentSrc,e.src,...Array.from(e.querySelectorAll("source"),s=>s.src)].filter(Boolean))],
        bucle: e.loop, auto: e.autoplay || !e.paused || (e.loop && !e.controls && e.muted),
      } : undefined;
    },
    animaciones(e: Element) {
      return e.getAnimations().flatMap(animacion => {
        const efecto = animacion.effect;
        if (!(efecto instanceof KeyframeEffect) || animacion instanceof CSSTransition) return [];
        const t = efecto.getTiming();
        if (!Number(t.duration) || t.iterations === 0) return [];
        return [{ duracion:Number(t.duration), retardo:t.delay ?? 0, veces:t.iterations === Infinity ? "infinite" : String(t.iterations),
          direccion:t.direction, relleno:t.fill, curva:t.easing, pseudo:efecto.pseudoElement, cuadros:efecto.getKeyframes() }];
      });
    },
    async nodo(e: Element, tag: string, c: CSSStyleDeclaration, visual: boolean) {
      const r = e.getBoundingClientRect();
      const estilos = leer.estilos(e, tag, c, r, visual);
      const hijos = visual ? [] : Array.from(e.childNodes).map(n => n.nodeType === 3 ? n.textContent ?? "" : indices.get(n as Element) ?? -1);
      const src = leer.fuente(e);
      const adornos = leer.adornos(e, r);
      const icono = await leer.icono(e, src, c, r);
      return { animaciones: leer.animaciones(e), video: leer.video(e), ascenso: e.hasAttribute("data-dive-ascent"), marca: e.getAttribute("class") || "", adornos, tag, hijos, estilos, src: icono || ( src && URL.canParse(src, document.baseURI) ? new URL(src, document.baseURI).href : ""), alt: e.getAttribute("alt") || "",
        controles: e.getAttribute("aria-controls") || "", titulo: e.getAttribute("aria-label") || "",
        href: e instanceof HTMLAnchorElement ? e.href : "", id: e.id, visible: r.width > 0 && r.height > 0 };
    },
  };
  const elementos = Array.from(document.querySelectorAll("body,body *"));
  // Los carruseles y menús cambian la cantidad y el orden de nodos al redimensionar.
  const indices = new Map<Element, number>();
  for (const [i, e] of elementos.entries()) {
    if (primera) e.setAttribute("data-geeper-pieza", String(i));
    indices.set(e, Number(e.getAttribute("data-geeper-pieza") ?? (1000000 + i)));
  }
  const fuentes = leer.letras();
  const omitidos = new Set<Element>();
  const nodos = [];
  const rutas = new Map<Element, string>();
  for (const [e, i] of indices) {
    const ruta = e.parentElement && e !== document.body ? rutas.get(e.parentElement) + "/" + Array.prototype.indexOf.call(e.parentElement.children, e) : "0";
    rutas.set(e, ruta);
    const c = getComputedStyle(e);
    const tag = !e.childNodes.length && c.maskImage !== "none" ? "svg" : e.localName;
    if ((e.parentElement && omitidos.has(e.parentElement)) || leer.sobra(e, tag, c)) {
      omitidos.add(e);
      continue;
    }
    const visual = /^(svg|canvas|video|model-viewer)$/.test(tag);
    if (visual) omitidos.add(e);
    nodos.push({ i, ruta, ...await leer.nodo(e, tag, c, visual) });
  }
  const raiz = getComputedStyle(document.documentElement);
  return { nodos, fuentes, suave: raiz.scrollBehavior === "smooth", canal: raiz.scrollbarGutter, fino: raiz.scrollbarWidth === "thin" };
}

type Lectura = Awaited<ReturnType<typeof medir>>;
type Nodo = Lectura["nodos"][number];
/** El mismo nodo en otro ancho y dónde van las reglas de ese ancho. Siempre en este orden: teléfono, tableta, monitor ancho. */
type Variante = readonly [Nodo | undefined, Map<string, string[]>];
const etiquetas = new Set("main article section header footer aside div span p b i u em strong small blockquote figcaption figure nav h1 h2 h3 h4 h5 h6 a img picture br hr ul ol li dl dt dd address time button details summary table tbody thead tr th td pre code label sup sub".split(" "));
const seguro = (v: string) => !/[;{}<>\\@]|url\s*\(|image-set\s*\(|expression\s*\(/i.test(v);
const clase = (i: number) => "gw" + i;

function armar(pc: Lectura, amplia: Lectura, tableta: Lectura, movil: Lectura, archivos: RecursosWeb, fotos: Map<number, string>, url: string, movimiento: Map<number,Movimiento>, botones: Map<number,string>, oceano: boolean) {
  const idiomaPie = /^https:\/\/(?:www\.)?dimerso\.com\/(es|en)(?:[/?#]|$)/.exec(url)?.[1];
  const mapa = new Map(pc.nodos.map(n => [n.i, n]));
  // Un componente que se vuelve a montar al cambiar el ancho pierde su identificador.
  function correspondencia(lectura: Lectura) {
    const indices = new Map(lectura.nodos.map(n => [n.i,n]));
    const rutas = new Map(lectura.nodos.map(n => [n.ruta,n]));
    const marcas = new Map<string,Nodo | null>();
    for (const n of lectura.nodos) if (n.marca) marcas.set(n.marca, marcas.has(n.marca) ? null : n);
    return (n: Nodo) => {
      const otro = indices.get(n.i) ?? marcas.get(n.marca) ?? rutas.get(n.ruta);
      return otro?.tag === n.tag ? otro : undefined;
    };
  }
  const ampliaDe = correspondencia(amplia);
  const movilDe = correspondencia(movil);
  const tabletaDe = correspondencia(tableta);
  const usados = new Set<string>();
  const modelos = [...new Set(archivos.modelos.values())];
  const visor = (src: string, atributo: string, poster?: string) => {
    usados.add(src);
    return `<model-viewer ${atributo} src="${src}" camera-controls auto-rotate loading="lazy"${poster ? ' poster="' + poster + '"' : ""}></model-viewer>`;
  };
  const estilos = (n: Nodo) => {
    const reglas: Record<string, string> = {};
    for (const p of propiedadesSalida) {
      let v = n.estilos[p];
      if (!v) continue;
      if (p === "background-image") {
        const urls: string[] = [];
        v = v.replace(/url\(["']?([^"')]+)["']?\)/g, (_, u) => {
          const local = archivos.archivo(u);
          if (!local) return "none";
          return "%%" + (urls.push(local) - 1) + "%%";
        });
        if (!seguro(v)) continue;
        v = v.replace(/%%(\d+)%%/g, (_, i) => urls[i] ? 'url("' + urls[i] + '")' : "none");
      } else if (!seguro(v)) continue;
      reglas[p] = v;
    }
    return reglas;
  };
  // Agrupa reglas iguales para que una lista larga de tarjetas siga siendo editable.
  const panoramica = new Map<string, string[]>();
  const escritorio = new Map<string, string[]>(), intermedio = new Map<string, string[]>(), celular = new Map<string, string[]>();
  function agregar(destino: Map<string, string[]>, selector: string, reglas: Record<string, string>) {
    const texto = Object.entries(reglas).map(([k,v]) => k + ":" + v).join(";");
    if (!texto) return;
    if (!destino.has(texto)) destino.set(texto, []);
    destino.get(texto)!.push(selector);
  }
  const secuencias: string[] = [];
  function animar(n:Nodo, selector:string) {
    const grupos = new Map<string,string[]>();
    for (const [j,a] of n.animaciones.entries()) {
      const nombre = "gwAnim" + n.i + "x" + j;
      if (a.pseudo && !/^::(after|before)$/.test(a.pseudo)) continue;
      const destino = selector + (a.pseudo || "");
      const parametros = [a.duracion+"ms",a.curva,a.retardo+"ms",a.veces,a.direccion,a.relleno].join(" ");
      if (!seguro(parametros)) continue;
      const cuadros = a.cuadros.map(f => {
        const reglas: string[] = [];
        for (const [k,v] of Object.entries(f)) {
          const propiedad = k === "easing" ? "animation-timing-function" : k.replace(/[A-Z]/g,letra=>"-"+letra.toLowerCase());
          if (!/^(transform|transform-origin|translate|rotate|scale|opacity|color|background-color|background-position|background-size|filter|clip-path|box-shadow|text-shadow|visibility|width|height|top|left|bottom|right|border-radius|stroke-dashoffset|animation-timing-function)$/.test(propiedad)) continue;
          if (seguro(String(v))) reglas.push(propiedad+":"+v);
        }
        return reglas.length ? Number(f.computedOffset)*100 + "%{" + reglas.join(";") + "}" : "";
      }).join("");
      if (!cuadros) continue;
      secuencias.push("@keyframes " + nombre + "{" + cuadros + "}");
      if (!grupos.has(destino)) grupos.set(destino,[]);
      grupos.get(destino)!.push(nombre + " " + parametros);
    }
    for (const [destino,lista] of grupos) secuencias.push(destino+"{animation:"+lista.join(",")+"}");
  }
  // Los marcadores de una lista y las capas decorativas también cambian
  // de tamaño o desaparecen cuando se reorganiza su contenedor.
  function adornar(n: Nodo, selector: string, variantes: Variante[]) {
    for (const lado of ["before","after"]) {
      const pseudo = selector + "::" + lado;
      const base = n.adornos.find(a => a.lado === lado)?.valores;
      if (base && seguro(base.content ?? "")) {
        agregar(escritorio,pseudo,Object.fromEntries(Object.entries(base).filter(([k,v]) => /^[a-z-]+$/.test(k) && seguro(v))));
      }
      for (const [otro,destino] of variantes) {
        if (!otro) continue;
        const valores = otro.adornos.find(a => a.lado === lado)?.valores;
        if (!valores || !seguro(valores.content ?? "")) {
          if (base) agregar(destino,pseudo,{content:"none"});
          continue;
        }
        agregar(destino,pseudo,Object.fromEntries(Object.entries(valores).filter(([k,v]) => /^[a-z-]+$/.test(k) && seguro(v) && base?.[k] !== v)));
      }
    }
  }
  function atributos(n: Nodo) {
    const id = /^[a-zA-Z][\w-]{0,100}$/.test(n.id) ? ' id="gw-' + n.id + '"' : "";
    const control = n.tag === "button" && /^[a-zA-Z][\w-]{0,100}$/.test(n.controles) ? ' aria-controls="gw-' + n.controles + '" aria-expanded="false"' : "";
    const cabecera = n.tag === "header" && pc.autoOcultar && n.estilos.position === "fixed" ? ' data-gw-cabecera=""' : "";
    const pie = idiomaPie && n.tag === "footer" && n.id === "mxd-footer" ? ' data-gw-idioma="' + idiomaPie + '"' : "";
    return 'class="' + clase(n.i) + '"' + (oceano ? marcarOceano(n.marca, n.ascenso) : "") + id + pie + cabecera + control + (botones.get(n.i) ?? "") + (n.titulo ? ' aria-label="' + esc(n.titulo) + '"' : "");
  }
  const hijosDe = (n: Nodo, enPicture = false) => n.hijos.map(h => typeof h === "string" ? esc(h) : pintar(h, enPicture)).join("");
  function modeloDe(n: Nodo) {
    if (n.tag !== "model-viewer" && (n.tag !== "canvas" || movimiento.has(n.i))) return;
    return archivos.modelos.get(n.src) ?? (modelos.length === 1 && !usados.size && !pc.nodos.some(x => x.tag === "model-viewer") ? modelos[0] : undefined);
  }
  function pelicula(n: Nodo, clip: Movimiento, attr: string, foto: string | undefined) {
    const poster = foto ? ' poster="' + foto + '"' : "";
    const auto = clip.auto ? " autoplay" : "";
    const bucle = clip.bucle ? " loop" : "";
    const recorrido = clip.recorrido ? ' data-gw-recorrido="' + clip.recorrido + '"' : "";
    const vertical = clip.movil ? ' data-gw-movil="' + clip.movil + '"' : "";
    const intermedia = clip.tableta ? ' data-gw-tableta="' + clip.tableta + '"' : "";
    const video = `<video src="${clip.src}"${vertical}${intermedia} muted playsinline preload="metadata"${recorrido}${poster}${auto}${bucle}`;
    if (clip.tipo === "demo") return `<div ${attr}>${video} class="gw-demo" role="button" tabindex="0" aria-label="${esc(n.titulo)}"></video><div class="gw-alterna">${hijosDe(n)}</div></div>`;
    return `${video} ${attr} ${clip.tipo === "lienzo" ? 'data-gw-fondo="" aria-hidden="true"' : 'controls'}></video>`;
  }
  function imagen(n: Nodo, attr: string, foto: string | undefined, enPicture: boolean, variantes: Variante[]) {
    // La fuente elegida por <picture> o srcset puede cambiar en cada ancho.
    // Si falta la de escritorio, aprovechar otra variante que sí se descargó.
    const medias = ["(max-width:760px)", "(min-width:761px) and (max-width:1100px)", "(min-width:1920px)"];
    const variantesFoto = variantes.map(([nodo], i) => ({
      media: medias[i], src: nodo && nodo.src !== n.src ? archivos.archivo(nodo.src) : undefined,
    }));
    const principal = foto ?? variantesFoto.find(v => v.src)?.src;
    if (!principal) return `<span ${attr}>${esc(n.alt)}</span>`;
    const img = `<img ${attr} src="${principal}" alt="${esc(n.alt)}">`;
    const fuentesHtml = variantesFoto.map(({ media, src }) =>
      src && src !== principal ? `<source media="${media}" srcset="${src}">` : "").join("");
    if (!fuentesHtml) return img;
    return enPicture ? fuentesHtml + img : `<picture style="display:contents">${fuentesHtml}${img}</picture>`;
  }
  function etiqueta(n: Nodo, attr: string) {
    const tag = etiquetas.has(n.tag) ? n.tag : "div";
    if (tag === "br" || tag === "hr") return "<" + tag + ">";
    let href = "";
    if (tag === "a" && /^(https?:|mailto:|tel:)/i.test(n.href)) {
      const enlace = n.href.startsWith(url.split("#")[0] + "#") ? "#gw-" + n.href.split("#")[1] : n.href;
      href = ' rel="noopener noreferrer" href="' + esc(enlace) + '"';
    }
    return `<${tag} ${attr}${href}>${hijosDe(n, tag === "picture")}</${tag}>`;
  }
  const visitados = new Set<number>();
  function pintar(i: number, enPicture = false): string {
    const n = mapa.get(i);
    if (!n || visitados.has(i)) return "";
    visitados.add(i);
    const variantes: Variante[] = [[movilDe(n), celular], [tabletaDe(n), intermedio], [ampliaDe(n), panoramica]];
    if ([n, ...variantes.map(([otro]) => otro)].every(x => !x || x.estilos.display === "none")) return "";
    const reglas = estilos(n);
    if (n.tag === "svg") reglas["background-color"] = "transparent";
    const selector = "." + clase(i);
    agregar(escritorio, selector, reglas);
    animar(n,selector);
    adornar(n, selector, variantes);
    for (const [otro, destino] of variantes) {
      if (otro) agregar(destino, selector, Object.fromEntries(Object.entries(estilos(otro)).filter(([k,v]) => reglas[k] !== v && !(k === "background-color" && n.tag === "svg"))));
    }
    const attr = atributos(n);
    const foto = archivos.archivo(n.src) || fotos.get(i);
    if (oceano && n.tag === "canvas" && n.marca.includes("DiveStage_canvas__")) {
      const fondo = foto ? ' style="background:center/cover url(' + foto + ')"' : "";
      return `<canvas ${attr} data-gw-oceano="" aria-hidden="true"${fondo}></canvas>`;
    }
    const modelo = modeloDe(n);
    if (modelo) return visor(modelo, attr, foto);
    const clip = movimiento.get(i);
    if (clip) return pelicula(n, clip, attr, foto);
    if (/^(img|video|svg|canvas|model-viewer)$/.test(n.tag)) return imagen(n, attr, foto, enPicture, variantes);
    return etiqueta(n, attr);
  }
  let html = pintar(0);
  // Las mallas de una escena WebGL ya aparecen en el lienzo. Conserva los
  // archivos en el ZIP sin añadir visores de cada pieza debajo del pie de página.
  const escena = pc.nodos.some(n => n.tag === "canvas" && n.visible);
  for (const mod of modelos) if (!usados.has(mod)) {
    html += escena ? `<span hidden data-gw-modelo="${mod}"></span>` : visor(mod, 'style="display:block;width:100%;height:60vh"');
  }
  const hoja = (reglas: Map<string, string[]>) => Array.from(reglas, ([t, s]) => s.join(",") + "{" + t + "}").join("\n");
  const tipos = new Set<string>();
  for (const f of [...pc.fuentes, ...amplia.fuentes, ...tableta.fuentes, ...movil.fuentes]) {
    const local = archivos.archivo(f.url, true);
    const rango = f.rango && seguro(f.rango) ? "unicode-range:" + f.rango + ";" : "";
    if (local && [f.familia, f.peso, f.estilo].every(seguro))
      tipos.add(`@font-face{font-family:${f.familia};src:url("${local}");font-weight:${f.peso || "normal"};font-style:${f.estilo || "normal"};font-display:swap;${rango}}`);
  }
  const css = [...tipos, ...(pc.suave ? ["@media(prefers-reduced-motion:no-preference){html{scroll-behavior:smooth}}"] : []), ...(pc.canal === "stable" ? [pc.fino ? "html{scrollbar-gutter:stable;scrollbar-width:thin}" : "html{scrollbar-gutter:stable}"] : []), "body{margin:0}.gw0 [data-gw-abierto]{visibility:visible!important;pointer-events:auto!important;opacity:1!important}.gw0 [data-gw-abierto] *{visibility:visible!important;pointer-events:auto!important}", hoja(escritorio), "@media(min-width:1920px){" + hoja(panoramica) + "}", "@media(min-width:761px) and (max-width:1100px){" + hoja(intermedio) + "}", "@media(max-width:760px){" + hoja(celular) + "}"].join("\n");
  const efectos = "\n@media(prefers-reduced-motion:no-preference){" + secuencias.join("\n") + "}" +
    ".gw0 video[data-gw-fondo]{object-fit:cover;pointer-events:none}.gw0 .gw-demo{cursor:pointer;width:100%;height:auto;display:block;grid-column:1/-1}.gw0 .gw-alterna{display:none}" +
    "@media(prefers-reduced-motion:reduce){.gw0 .gw-demo{display:none}.gw0 .gw-alterna{display:contents}}";
  if (!html || visitados.size < 2) throw new Error("La web no mostró contenido.");
  const resultado = Diseno.safeParse({ proyecto: {}, html, css: css + efectos });
  if (!resultado.success) throw new Error("La página es demasiado grande para el editor. Prueba con una página más pequeña del sitio.");
  return resultado.data;
}

async function medir(page: Page, ancho: number, rapida: boolean, alto = 900) {
  await page.setViewportSize({ width: ancho, height: alto });
  const autoOcultar = await page.evaluate(async corta => {
    const cabecera = document.querySelector("header:has(nav)");
    const inicio = cabecera?.getBoundingClientRect();
    let oculta = false;
    for (const img of document.images) img.loading = "eager";
    for (let y = 0; y < Math.min(60_000, document.documentElement.scrollHeight); y += 750) {
      window.scrollTo({ top: y, behavior: "instant" });
      await new Promise(r => setTimeout(r, corta ? 18 : 90));
      if (y === 1500 && cabecera && inicio && inicio.bottom > 0 && getComputedStyle(cabecera).position === "fixed") {
        await new Promise(r => setTimeout(r,350));
        oculta = cabecera.getBoundingClientRect().bottom <= 1;
      }
    }
    window.scrollTo({ top: 0, behavior: "instant" });
    await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1800))]);
    return oculta;
  }, rapida);
  await page.waitForTimeout(rapida ? 190 : 650);
  return { ...await page.evaluate(observar, { props: propiedades, primera: ancho === 1440 }), autoOcultar };
}

export interface SesionSitio {
  navegador: Browser;
  cache: Map<string, { body: Buffer; contentType: string }>;
  portada: boolean;
  menus: Map<string,string>;
}

async function leerMenus(page: Page, menus: Map<string,string>) {
  for (const boton of await page.locator("header button[aria-controls]").all()) {
    if (!await boton.isVisible()) continue;
    const id = await boton.getAttribute("aria-controls");
    if (!id || !/^[a-zA-Z][\w-]{0,100}$/.test(id)) continue;
    await boton.hover({timeout: 1200}).catch(() => {});
    if (await boton.evaluate(e => e.matches('nav button[type="button"][aria-expanded="false"]') && !e.closest("form"))) {
      await boton.click({timeout: 1300}).catch(() => {});
    }
    await page.waitForTimeout(300);
    const lista = await page.evaluate(clave => Array.from(document.getElementById(clave)?.querySelectorAll("a[href]") ?? [], a => ({
      url: (a as HTMLAnchorElement).href, texto: (a as HTMLElement).innerText.split("\n")[0]?.trim()
    })), id);
    const links = lista.filter(a => a.texto && /^https?:/.test(a.url)).map(a => `<a href="${esc(a.url)}">${esc(a.texto!)}</a>`).join("");
    if (links) menus.set("gw-" + id, links);
    await page.keyboard.press("Escape");
  }
  await page.mouse.move(0, 0);
}

/** Responde un pedido de la página: de lo guardado en la sesión o de la red pública, sin seguir redirecciones. */
async function atender(route: Route, page: Page, sesion?: SesionSitio) {
  const req = route.request();
  if (req.method() !== "GET" || req.resourceType() === "media" || (req.isNavigationRequest() && req.frame() !== page.mainFrame())) return await route.abort();
  const enCache = sesion?.cache.get(req.url());
  if (enCache) return await route.fulfill({ ...enCache, headers: { "access-control-allow-origin": "*" } });
  const destino = new URL(req.url());
  if (process.env.GEEPER_REPLICAR_LOCAL !== "1") await asegurarPublica(destino);
  else if (!/^https?:$/.test(destino.protocol)) return await route.abort();
  // No dejar que el navegador siga redirecciones fuera de la comprobación.
  const respuesta = await route.fetch({ maxRedirects: 0, timeout: 15000 });
  try {
    if (respuesta.status() >= 300 && respuesta.status() < 400) return await route.abort();
    if (sesion && respuesta.status() === 200 && sesion.cache.size < 300 && ["script","stylesheet","image","font"].includes(req.resourceType())) {
      const body = await respuesta.body();
      if (body.length < 900000) sesion.cache.set(req.url(), { body, contentType: respuesta.headers()["content-type"] ?? "application/octet-stream" });
    }
    await route.fulfill({ response: respuesta });
  } finally { await respuesta.dispose(); }
}

/** Un visor puede posponer la petición hasta el primer clic. Lee sólo sus modelos
 * declarados, con las mismas restricciones de red que el resto de la página. */
async function pedirModelos(page: Page, nodos: Nodo[], recursos: RecursosWeb) {
  const modelos = nodos.filter(n => n.tag === "model-viewer" && recursos.falta(n.src)).map(n => n.src);
  if (modelos.length) await page.evaluate(async urls => {
    for (const u of urls) {
      await fetch(u, { credentials: "omit", signal: AbortSignal.timeout(8000) }).then(r => r.arrayBuffer()).catch(() => {});
    }
  }, [...new Set(modelos)].slice(0, 24));
}

/** Captura lo dibujado (iconos, lienzos) y las fotos que no se pudieron guardar tal cual. */
async function fotografiar(page: Page, nodos: Nodo[], recursos: RecursosWeb) {
  const fotos = new Map<number, string>();
  for (const n of nodos) {
    if (!n.visible || (n.video && recursos.archivo(n.src)) || n.src.startsWith("data:image/png;") || !(/^(svg|canvas|video|model-viewer)$/.test(n.tag) || (n.tag === "img" && !recursos.archivo(n.src)))) continue;
    const b = await page.locator(`[data-geeper-pieza="${n.i}"]`).first().screenshot({ omitBackground: true, timeout: 1600 }).catch(() => null);
    const nombre = b && recursos.foto(b);
    if (nombre) fotos.set(n.i, nombre);
  }
  return fotos;
}

/** El primer video de la lista que se pudo guardar. */
async function primerVideo(recursos: RecursosWeb, urls: string[]) {
  for (const u of urls) {
    const ruta = await recursos.video(u);
    if (ruta) return ruta;
  }
}

async function videosDeBotones(pestanas: Awaited<ReturnType<typeof leerPestanas>>, recursos: RecursosWeb) {
  const botones = new Map<number,string>();
  for (const p of pestanas) {
    const clip = await primerVideo(recursos, p.urls);
    if (!clip) continue;
    const poster = recursos.archivo(p.poster);
    botones.set(p.i, ` data-gw-video="${clip}" data-gw-texto="${esc(p.descripcion)}"${poster ? ' data-gw-poster="' + poster + '"' : ""}${p.dialogo ? ' data-gw-ampliar=""' : ""}`);
  }
  return botones;
}

export async function copiarPropia(url: string, carpeta: string, sesion?: SesionSitio) {
  const { chromium } = await import("playwright-core");
  const navegador = sesion?.navegador ?? await chromium.launch({ executablePath: rutaChrome() });
  let pagina: Page | undefined;
  const secundaria = !!sesion && !sesion.portada;
  const reloj = setTimeout(() => void pagina?.close().catch(() => {}), secundaria ? 120_000 : 360_000);
  try {
    const page = await navegador.newPage({ viewport: { width: 1440, height: 900 }, serviceWorkers: "block", reducedMotion: "no-preference", acceptDownloads: false });
    pagina = page;
    const recursos = new RecursosWeb();
    const pendientes: Promise<void>[] = [];
    await page.context().routeWebSocket("**/*", socket => socket.close());
    await page.context().route("**/*", route => atender(route, page, sesion).catch(() => route.abort().catch(() => {})));
    page.on("response", r => pendientes.push(recursos.recibir(r).catch(() => {})));
    const respuesta = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
    if (!respuesta?.ok()) throw new Error("No se pudo leer el contenido de la web.");
    if (!secundaria) await page.waitForLoadState("networkidle", {timeout: 3500}).catch(() => {});
    if (secundaria) await page.waitForTimeout(350);
    if (await page.locator('input[type="password"]').count()) throw new Error("No se importan páginas de acceso.");
    const pc = await medir(page, 1440, secundaria);
    const oceano = await admiteOceano(page.url(), pc.nodos);
    const movimiento = oceano ? new Map<number,Movimiento>() : await grabarLienzos(page,recursos,!secundaria).catch(() => new Map<number,Movimiento>());
    const regionDemo = pc.nodos.find(n => /^Demo /i.test(n.titulo) && n.visible);
    const demo = regionDemo && await grabarDemo(page,recursos,regionDemo.i).catch(() => null);
    if (demo) movimiento.set(demo.i,demo.movimiento);
    if (sesion?.portada) await leerMenus(page, sesion.menus);
    await Promise.all(pendientes);
    await pedirModelos(page, pc.nodos, recursos);
    const fotos = await fotografiar(page, pc.nodos, recursos);
    const pestanas = await leerPestanas(page);
    // Cada formato recompone la escena. Un recorte del vídeo horizontal
    // puede quitar el modelo del encuadre o encoger los controles.
    async function variante(ancho: number, clave: "tableta" | "movil") {
      const lectura = await medir(page, ancho, secundaria);
      for (const [i,clip] of movimiento) {
        if (clip.tipo === "demo") {
          const otra = await grabarDemo(page,recursos,i).catch(()=>null);
          if (otra) clip[clave] = otra.movimiento.src;
        } else if (clip.recorrido && !secundaria) {
          const otra = await grabarFondo(page,recursos).catch(()=>null);
          if (otra?.movimiento.recorrido) clip[clave] = otra.movimiento.src;
        }
      }
      return lectura;
    }
    // En monitores anchos cambian márgenes, tipografía y anclas del escenario 3D.
    // Sólo se guardan diferencias respecto al escritorio de 1440 px.
    const amplia = await medir(page, 2400, true, 975);
    const tableta = await variante(820,"tableta");
    const movil = await variante(390,"movil");
    await Promise.all(pendientes);
    const videos = [...pc.nodos,...tableta.nodos,...movil.nodos].filter(n => n.video);
    const fuentes = [...new Set([...videos.flatMap(n => n.video!.urls), ...pestanas.flatMap(p=>p.urls)])];
    await cargarVideos(page, fuentes.filter(u=>recursos.falta(u)));
    await Promise.all(pendientes);
    for (const n of videos) {
      if (movimiento.has(n.i)) continue;
      const ruta = await primerVideo(recursos, n.video!.urls);
      if (ruta) movimiento.set(n.i,{src:ruta,tipo:"video",auto:n.video!.auto,bucle:n.video!.bucle});
    }
    const botones = await videosDeBotones(pestanas, recursos);
    recursos.prepararModelos();
    const diseno = armar(pc, amplia, tableta, movil, recursos, fotos, page.url(),movimiento,botones,oceano);
    await recursos.escribir(carpeta);
    return diseno;
  } finally {
    clearTimeout(reloj);
    if (sesion) await pagina?.close().catch(() => {});
    else await navegador.close();
  }
}
