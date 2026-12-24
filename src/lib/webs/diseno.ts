/**
 * «Diseñar a mano»: la web armada en el editor visual (GrapesJS). El editor guarda su proyecto y lo que
 * exporta (HTML y CSS); el sitio sale de ahí con las letras, los colores y el poco JavaScript del estilo
 * elegido, que siguen siendo el kit de la web. Puro: se prueba sin disco ni navegador.
 */
import { z } from "zod";
import { esc } from "../invitaciones/compilar";
import { CATALOGO } from "./catalogo";
import { compilar, enlacesMenu, type Piezas } from "./compilar";
import { bloquesConMovimiento, scriptEfectos } from "./efectos";
import { TIPOS_SECCION, type Web } from "./esquema";
import { contactoDe, contactos } from "./contacto";
import { CSS_CUENTA, cuentaRegresiva, fechaDePartida } from "./plantillas";
import { PINTORES, type Ctx } from "./secciones";
import { seccionNueva } from "./textos";

export const MAX_HTML = 2_000_000;
// Al guardar, GrapesJS expande los selectores compartidos de las réplicas.
// El límite conjunto de proyecto, HTML y CSS sigue siendo MAX_PROYECTO.
export const MAX_CSS = 3_000_000;
/** El proyecto del editor (componentes, estilos, páginas). Sólo lo lee el editor. */
export const MAX_PROYECTO = 8_000_000;

export const Diseno = z.object({
  proyecto: z.record(z.string(), z.unknown()),
  html: z.string().max(MAX_HTML),
  css: z.string().max(MAX_CSS),
});
export type Diseno = z.infer<typeof Diseno>;

/** Dirección de los medios mientras se edita: el editor los pide a Geeper. */
export const prefijoMedios = (id: string) => `/api/webs/${id}/medios/`;

const NOMBRE_MEDIO = /^[\w-]+\.(webp|png|jpg|jpeg|svg|gif|avif)$/i;
export const nombreMedioValido = (n: string) => NOMBRE_MEDIO.test(n);

/** Lo que llega del editor, tal como se publica: medios relativos y sin código que se ejecute. */
export function limpiarDiseno(d: Diseno, id: string): Diseno {
  const prefijo = new RegExp(`(?:https?://[^/"'\\s)]+)?${prefijoMedios(id).replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}`, "g");
  const html = d.html
    .replace(/^\s*<body[^>]*>/i, "")
    .replace(/<\/body>\s*$/i, "")
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, "")
    .replace(/<script\b[^>]*>/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src|action|formaction)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"')
    .replace(prefijo, "medios/");
  const css = d.css.replace(prefijo, "medios/").replace(/<\/style/gi, "");
  return { proyecto: d.proyecto, html, css };
}

const MEDIO_EN_TEXTO = /medios\/([\w-]+\.(?:webp|png|jpg|jpeg|svg|gif|avif|glb|gltf|mp4|webm|woff2?))/gi;

/** Cambia cada `medios/<nombre>` por lo que diga `medio` (data: en la vista previa, ruta al publicar). */
export function conMedios(texto: string, medio: Ctx["medio"]): string {
  return texto.replace(MEDIO_EN_TEXTO, (todo, n: string) => medio(n) ?? todo);
}

/** Las familias de `disponibles` que nombra el CSS del diseño (las del estilo ya van siempre). */
export function familiasUsadas(css: string, disponibles: readonly string[]): string[] {
  const nombrado = css.toLowerCase();
  return disponibles.filter((f) => nombrado.includes(f.toLowerCase()));
}

// Sólo las interacciones del menú generado. Nunca se ejecuta código de la web importada.
const MENU_IMPORTADO = `
document.querySelectorAll('.gw0 button[aria-controls^="gw-"]').forEach(function(b){
  if(b.hasAttribute("data-gw-video"))return;
  var panel=document.getElementById(b.getAttribute('aria-controls'));
  if(!panel)return;
  function abrir(si){
    b.setAttribute('aria-expanded',String(si));
    panel.toggleAttribute('data-gw-abierto',si);
  }
  b.addEventListener('click',function(e){
    e.stopPropagation();
    var mostrar=!panel.hasAttribute('data-gw-abierto');
    document.dispatchEvent(new Event('gw-cerrar'));
    abrir(mostrar);
  });
  document.addEventListener('gw-cerrar',function(){abrir(false)});
  document.addEventListener('click',function(e){if(!panel.contains(e.target))abrir(false)});
  panel.addEventListener('click',function(){abrir(false)});
  document.addEventListener('keydown',function(e){if(e.key==='Escape')abrir(false)});
});`;

// Sólo se activa cuando la propia cabecera se retiró durante el recorrido.
const CABECERA_IMPORTADA = `
document.querySelectorAll('header[data-gw-cabecera]').forEach(function(h){
  var previo=scrollY;
  function mostrar(){h.style.transform='none'}
  h.addEventListener('focusin',mostrar);
  window.addEventListener('scroll',function(){
    var y=scrollY;
    if(y<h.offsetHeight || y<previo-6)mostrar();
    else if(y>previo+6 && !h.matches(':focus-within') && !h.querySelector('[aria-expanded=true]')){
      h.style.transform='translateY(-100%)';
    }
    if(Math.abs(y-previo)>6)previo=y;
  },{passive:true});
});`;

// Controles locales de medios. Respeta la preferencia de movimiento reducido.
const VIDEO_IMPORTADO = `
(function(){
  var reducir=matchMedia('(prefers-reduced-motion: reduce)');
  document.querySelectorAll('.gw0 video').forEach(function(v){
    v.muted=true;
    if(v.dataset.gwMovil||v.dataset.gwTableta){
      var horizontal=v.getAttribute('src');
      var movil=matchMedia('(max-width:760px)');
      var tableta=matchMedia('(max-width:1100px)');
      function adaptar(){
        var fuente=(movil.matches && v.dataset.gwMovil)||(tableta.matches && v.dataset.gwTableta)||horizontal;
        if(v.getAttribute('src')!==fuente)v.src=fuente;
      }
      adaptar();
      movil.addEventListener('change',adaptar);
      tableta.addEventListener('change',adaptar);
    }
    if(reducir.matches && v.autoplay){v.autoplay=false;v.pause()}
    if(v.classList.contains('gw-demo')){
      function alternar(){if(v.paused)v.play().catch(function(){});else v.pause()}
      v.addEventListener('click',alternar);
      v.addEventListener('keydown',function(e){if(e.key===' '||e.key==='Enter'){e.preventDefault();alternar()}});
      v.addEventListener('play',function(){v.setAttribute('aria-pressed','true')});
      v.addEventListener('pause',function(){v.setAttribute('aria-pressed','false')});
      return;
    }
    var inicio=Number(v.dataset.gwRecorrido);
    if(inicio && !reducir.matches){
      var pendiente=false;
      function actualizar(){
        pendiente=false;
        if(!isFinite(v.duration) || v.duration<=inicio)return;
        var avance=Math.min(1,scrollY/Math.max(1,document.documentElement.scrollHeight-innerHeight));
        if(avance<=0){
          if(v.currentTime>=inicio)v.currentTime=0;
          if(v.paused)v.play().catch(function(){});
        }else{
          v.pause();
          var tiempo=inicio+(v.duration-inicio-.08)*avance;
          if(!v.seeking && Math.abs(v.currentTime-tiempo)>.018)v.currentTime=tiempo;
        }
      }
      window.addEventListener('scroll',function(){
        if(!pendiente){pendiente=true;requestAnimationFrame(actualizar)}
      },{passive:true});
      v.addEventListener('loadedmetadata',actualizar);
      v.addEventListener('seeked',function(){if(scrollY>0 && !pendiente){pendiente=true;requestAnimationFrame(actualizar)}});
      v.addEventListener('timeupdate',function(){if(!v.paused && v.currentTime>=inicio)actualizar()});
      actualizar();
    }
    if(v.hasAttribute('data-gw-fondo'))return;
    var boton=v.parentElement.querySelector('button[aria-label*="vídeo" i],button[aria-label*="video" i]');
    if(boton){
      boton.addEventListener('click',function(){if(v.paused)v.play().catch(function(){});else v.pause()});
      v.addEventListener('play',function(){boton.setAttribute('aria-label','Pausar el vídeo')});
      v.addEventListener('pause',function(){boton.setAttribute('aria-label','Reproducir el vídeo')});
    }
  });
  document.querySelectorAll('button[data-gw-video]').forEach(function(b){
    b.addEventListener('click',function(){
      var panel=document.getElementById(b.getAttribute('aria-controls'));
      var v=panel && panel.querySelector('video');
      if(!v){
        var dlg=document.createElement('dialog');
        var cierre=document.createElement('button');
        cierre.textContent='Cerrar';
        cierre.onclick=function(){dlg.close()};
        v=document.createElement('video');
        v.style.cssText='width:85vw;max-height:78vh;display:block';
        v.controls=true;v.playsInline=true;
        dlg.append(cierre,v);
        document.body.append(dlg);
        dlg.onclose=function(){v.pause();dlg.remove()};
        dlg.showModal();
      }else{
        document.querySelectorAll('button[data-gw-video][aria-controls]').forEach(function(t){
          if(t.getAttribute('aria-controls')===panel.id)t.setAttribute('aria-pressed',String(t===b));
        });
        var texto=panel.querySelector('figcaption,p');
        if(texto && b.dataset.gwTexto)texto.textContent=b.dataset.gwTexto;
      }
      v.muted=true;v.poster=b.dataset.gwPoster||'';v.src=b.dataset.gwVideo;
      v.play().catch(function(){});
    });
  });
})();`;

/** Las piezas del sitio con el cuerpo del diseño y, encima de su CSS, la hoja del estilo elegido. */
export function piezasDiseno(web: Web, d: Pick<Diseno, "html" | "css">, medio: Ctx["medio"], disponibles: readonly string[] = []): Piezas {
  const base = compilar(web, medio);
  return {
    ...base,
    script: base.script + (d.html.includes("data-gw-cabecera") ? CABECERA_IMPORTADA : "") + (d.html.includes('aria-controls="gw-') ? MENU_IMPORTADO : "") + (d.html.includes("<video ") || d.html.includes("data-gw-video=") ? VIDEO_IMPORTADO : "") + scriptEfectos(d.html),
    cuerpo: conMedios(d.html, medio),
    estilos: `${base.estilos}\n/* Diseño a mano */\n${conMedios(d.css, medio)}`,
    familias: [...new Set([...base.familias, ...familiasUsadas(d.css, disponibles)])],
  };
}

export interface Bloque {
  id: string;
  nombre: string;
  /** Agrupa los bloques en el panel. */
  categoria: string;
  /** HTML, o un componente del editor (imagen, video, mapa) descrito como objeto. */
  html: string | Record<string, unknown>;
  /** Al soltarlo se abre lo suyo (elegir la imagen). */
  activar?: boolean;
}

const BASICOS = "Básicos";
const ARMAR = "Para armar";
// Clases propias con prefijo `g-` para no chocar con las del estilo; usan sus variables.
const CSS_COLUMNAS = "<style>.g-columnas{display:grid;gap:1.5rem;grid-template-columns:repeat(auto-fit,minmax(min(14rem,100%),1fr));align-items:start}</style>";
const CSS_TARJETA = "<style>.g-tarjeta{background:var(--superficie);border:1px solid var(--borde);border-radius:var(--radio);padding:1.5rem}.g-tarjeta p{color:var(--tenue)}</style>";

/** Las piezas sueltas, como los widgets de un constructor de páginas. Con los datos reales del negocio. */
export function bloquesBasicos(web: Web): Bloque[] {
  const n = web.negocio;
  const principal = contactoDe(n);
  const wa = contactos(n).find((c) => c.href.startsWith("https://wa.me/"));
  const lugar = [n.direccion, n.ciudad].filter(Boolean).join(", ");
  const b = (id: string, nombre: string, categoria: string, html: Bloque["html"], activar?: boolean): Bloque => ({ id: `geeper-${id}`, nombre, categoria, html, ...(activar ? { activar } : {}) });
  return [
    b("seccion", "Sección vacía", ARMAR, `<section><div class="ancho"><h2>Título de la sección</h2><p>Escribe aquí lo que quieras contar.</p></div></section>`),
    b("columnas-2", "Dos columnas", ARMAR, `<div class="g-columnas"><div><h3>Primera columna</h3><p>Escribe aquí.</p></div><div><h3>Segunda columna</h3><p>Escribe aquí.</p></div></div>${CSS_COLUMNAS}`),
    b("columnas-3", "Tres columnas", ARMAR, `<div class="g-columnas"><div><h3>Uno</h3><p>Escribe aquí.</p></div><div><h3>Dos</h3><p>Escribe aquí.</p></div><div><h3>Tres</h3><p>Escribe aquí.</p></div></div>${CSS_COLUMNAS}`),
    b("imagen-texto", "Imagen y texto", ARMAR, `<div class="g-columnas"><img alt="" style="width:100%;border-radius:var(--radio)"><div><h2>Un título</h2><p>Cuenta algo sobre esta imagen.</p></div></div>${CSS_COLUMNAS}`),
    b("tarjeta", "Tarjeta", ARMAR, `<div class="g-tarjeta"><h3>Título de la tarjeta</h3><p>Un texto corto.</p></div>${CSS_TARJETA}`),
    b("espacio", "Espacio", ARMAR, `<div style="height:3rem"></div>`),
    b("linea", "Línea", ARMAR, `<hr style="border:0;border-top:1px solid var(--borde);margin-block:2rem">`),
    b("titulo", "Título", BASICOS, `<h2>Un título</h2>`),
    b("texto", "Texto", BASICOS, `<p>Escribe aquí tu texto.</p>`),
    b("lista", "Lista", BASICOS, `<ul style="list-style:disc;padding-left:1.25rem"><li>Primer punto</li><li>Segundo punto</li><li>Tercer punto</li></ul>`),
    b("boton", "Botón", BASICOS, `<a class="boton" href="${esc(principal?.href ?? "#")}" rel="noopener">${principal ? "Escríbenos" : "Botón"}</a>`),
    ...(wa ? [b("whatsapp", "Botón de WhatsApp", BASICOS, `<a class="boton" href="${esc(wa.href)}" rel="noopener">Escríbenos por WhatsApp</a>`)] : []),
    b("enlace", "Enlace", BASICOS, `<a href="#">Un enlace</a>`),
    b("imagen", "Imagen", BASICOS, { type: "image", style: { width: "100%", "border-radius": "var(--radio)" }, attributes: { alt: "" } }, true),
    b("galeria", "Galería", BASICOS, `<div class="g-columnas"><img alt=""><img alt=""><img alt=""></div>${CSS_COLUMNAS}`),
    b("video", "Video (YouTube o archivo)", BASICOS, { type: "video", provider: "yt", style: { width: "100%", height: "360px" } }),
    b("mapa", "Mapa", BASICOS, { type: "map", address: lugar || "Costa Rica", style: { width: "100%", height: "320px", border: "0" } }),
    b("cuenta", "Cuenta regresiva", BASICOS, `${cuentaRegresiva(fechaDePartida())}<style>${CSS_CUENTA}</style>`),
    b("cita", "Cita", BASICOS, `<blockquote style="border-left:4px solid var(--acento);padding-left:1.25rem"><p>Escribe aquí lo que dijo una persona real.</p><p style="color:var(--tenue)">— Su nombre</p></blockquote>`),
  ];
}

/**
 * Las secciones del catálogo, en cada variante y con los datos de esta web, para arrastrarlas al
 * diseño. Si la sección ya está en la web se usan sus textos; si no, los de partida.
 */
export function bloquesCatalogo(web: Web, medio: Ctx["medio"]): Bloque[] {
  const enlaces = enlacesMenu(web.secciones);
  const ctx: Ctx = { web, medio, enlaces };
  const out: Bloque[] = [];
  for (const tipo of TIPOS_SECCION) {
    const info = CATALOGO[tipo];
    if (info.oculta) continue;
    const propia = web.secciones.find((s) => s.tipo === tipo) ?? seccionNueva(tipo, web.negocio, web.objetivo);
    for (const variante of info.variantes) {
      const html = PINTORES[tipo]({ ...propia, variante }, ctx);
      if (html) out.push({ id: `geeper-${tipo}-${variante}`, nombre: info.variantes.length > 1 ? `${info.nombre} (${variante})` : info.nombre, categoria: "Secciones de tu web", html });
    }
  }
  return [...out, ...bloquesConMovimiento(web, esc), ...bloquesBasicos(web)];
}
