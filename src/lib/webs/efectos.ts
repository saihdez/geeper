/**
 * Movimiento de las webs: «Con vida» (portada por palabras, listas en cascada, preguntas que se abren suave) y
 * las piezas «Con movimiento» del diseñador. Ideas de React Bits; el código es propio, porque su licencia no deja
 * redistribuir los componentes ni portados (docs/DECISIONES.md §112). Sin JavaScript, con «Ninguno» o con
 * movimiento reducido, todo queda quieto y legible. Puro.
 */
import { FOTO_RELLENO } from "./plantillas";
import type { Web } from "./esquema";

const CURVA = "cubic-bezier(.23,1,.32,1)";
/** Lo que entra en cascada dentro de una sección. */
const PIEZAS = ":is(.tarjetas>li,.lista>li,.planes>li,.pasos ol>li,.grupos>div,.pregunta,.g-tarjetas>li,.g-pasos>li,.g-carta>li,.g-galeria>img)";
const PORTADA = ":is(.portada,#s-portada)";

export const CSS_EFECTOS = `@media(prefers-reduced-motion:no-preference){
.js.vivo{interpolate-size:allow-keywords}
.js.vivo .aparece ${PIEZAS}{opacity:0;transform:translateY(1rem);transition:opacity .45s ${CURVA},transform .45s ${CURVA};transition-delay:calc(var(--turno,5)*60ms)}
.js.vivo .aparece.visto ${PIEZAS}{opacity:1;transform:none}
${[0, 1, 2, 3, 4].map((i) => `.js.vivo ${PIEZAS}:nth-child(${i + 1}){--turno:${i}}`).join("\n")}
.js.vivo ${PORTADA} .aparece{opacity:1;transform:none;transition:none}
.js.vivo ${PORTADA} :is(.bajada,.g-bajada,.botones,.foto,.g-foto,.g-cuenta,.boton:not(.botones .boton)){animation:sube .55s ${CURVA} backwards}
.js.vivo .palabra{animation:enfoca .55s ${CURVA} backwards}
.js.vivo ${PORTADA} :is(.bajada,.g-bajada){animation-delay:.18s}
.js.vivo ${PORTADA} :is(.botones,.g-cuenta,.boton:not(.botones .boton)){animation-delay:.26s}
.js.vivo ${PORTADA} :is(.foto,.g-foto){animation-delay:.12s}
.js.vivo .palabra{animation-delay:calc(var(--turno)*40ms)}
.js.vivo details::details-content{block-size:0;overflow:clip;transition:block-size .25s ${CURVA},content-visibility .25s allow-discrete}
.js.vivo details[open]::details-content{block-size:auto}
}
@supports(animation-timeline:view()){@media(prefers-reduced-motion:no-preference){.js.vivo .fila-muestra .foto img{animation:acerca linear both;animation-timeline:view();animation-range:entry 0% cover 40%}}}
.palabra{display:inline-block}
@keyframes sube{from{opacity:0;transform:translateY(1.1rem)}}
@keyframes enfoca{from{opacity:0;filter:blur(8px);transform:translateY(.4em)}}
@keyframes acerca{from{transform:scale(.94)}}
.g-cinta{position:relative;overflow:hidden;border-block:1px solid var(--borde);padding-block:1.25rem}
.g-cinta ul{display:flex;flex-wrap:wrap;justify-content:center;gap:.5rem 3rem;font:600 clamp(1.15rem,2.4vw,1.7rem)/1.3 var(--titulos)}
.g-cinta.corre{display:flex;gap:3rem;padding-right:0}
.g-cinta.corre ul{flex:none;flex-wrap:nowrap;white-space:nowrap;animation:pasa var(--dura,30s) linear infinite}
.g-cinta.corre.quieta ul{animation-play-state:paused}
@media(hover:hover) and (pointer:fine){.g-cinta.corre:hover ul{animation-play-state:paused}}
.g-cinta button{position:absolute;right:.75rem;top:50%;translate:0 -50%;z-index:1;box-shadow:0 0 0 .6rem var(--fondo)}
@keyframes pasa{to{transform:translateX(calc(-100% - 3rem))}}
.g-control{min-width:2.75rem;height:2.75rem;border-radius:999px;border:1px solid var(--borde);background:var(--fondo);color:var(--tinta);font:600 1rem/1 var(--texto);cursor:pointer;transition:transform .15s ${CURVA}}
.g-control:active{transform:scale(.96)}
.g-control[disabled]{opacity:.4;cursor:default}
.g-palabras{color:var(--enlace)}
.g-palabras b{font-weight:inherit}
.g-palabras b+b::before{content:" · "}
.g-palabras.cambia{display:inline-grid;vertical-align:bottom}
.g-palabras.cambia b{grid-area:1/1;opacity:0;filter:blur(5px);transform:translateY(.4em);transition:opacity .3s ${CURVA},transform .3s ${CURVA},filter .3s ${CURVA}}
.g-palabras.cambia b::before{content:none}
.g-palabras.cambia b.ya{transform:translateY(-.4em)}
.g-palabras.cambia b.va{opacity:1;filter:none;transform:none}
.g-cifras{display:flex;flex-wrap:wrap;gap:2rem 4rem}
.g-cifras b{display:block;font:700 clamp(2.4rem,7vw,4.5rem)/1.05 var(--titulos);letter-spacing:-.03em;font-variant-numeric:tabular-nums}
.g-cifras p{color:var(--tenue);max-width:18rem;margin-top:.5rem}
.g-desliza{display:flex;gap:1rem;overflow-x:auto;scroll-snap-type:x mandatory;overscroll-behavior-x:contain;padding-bottom:.75rem}
.g-desliza img{flex:none;width:min(26rem,82%);aspect-ratio:4/3;object-fit:cover;border-radius:min(var(--radio),18px);scroll-snap-align:start}
.g-flechas{display:flex;gap:.5rem;margin-top:.75rem}
.g-pila{display:grid;gap:1.25rem}
.g-pila>article{background:var(--fondo);border:1px solid var(--borde);border-radius:min(var(--radio),18px);padding:clamp(1.5rem,5vw,3rem);min-height:14rem}
.g-pila>article p{color:var(--tenue);max-width:38rem}
@media(min-height:40rem) and (prefers-reduced-motion:no-preference){.js.mueve .g-pila>article{position:sticky;top:5.5rem}.js.mueve .g-pila>article:nth-child(2){top:6.5rem}.js.mueve .g-pila>article:nth-child(n+3){top:7.5rem}}
.g-puntos{position:relative;isolation:isolate;min-height:min(80vh,44rem);display:grid;align-items:center;background:radial-gradient(color-mix(in srgb,var(--tinta) 22%,transparent) 1.2px,transparent 1.6px) 0 0/28px 28px}
.g-puntos.lienzo{background:none}
.g-puntos>canvas{position:absolute;inset:0;z-index:-1;width:100%;height:100%;pointer-events:none}
.g-puntos .g-bajada{color:var(--tenue);font-size:1.2rem;max-width:38rem;margin-block:1.25rem 2rem}
.g-fotos,.g-funde{display:grid;gap:.75rem;grid-template-columns:repeat(auto-fit,minmax(min(18rem,100%),1fr))}
.g-fotos img,.g-funde img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:min(var(--radio),18px)}
.g-funde.pasa{grid-template-columns:minmax(0,1fr);isolation:isolate}
.g-funde.pasa img{grid-area:1/1;aspect-ratio:16/9;opacity:0}
.g-funde.pasa img.va{opacity:1;z-index:1}
.g-crece img[role=button]{cursor:zoom-in}
.g-crece img:focus-visible{outline:3px solid var(--enlace);outline-offset:3px}
.g-visor{margin:auto;padding:0;border:0;background:none;max-width:none;max-height:none;overflow:visible}
.g-visor::backdrop{background:color-mix(in srgb,var(--fondo) 92%,transparent)}
.g-visor img{max-width:92vw;max-height:80vh;max-height:80svh;width:auto;height:auto;margin-inline:auto;border-radius:min(var(--radio),18px);cursor:zoom-out}
.g-visor .g-control{display:block;margin:1rem auto 0}
::view-transition-group(*){animation-duration:.32s;animation-timing-function:${CURVA}}
::view-transition-old(crece),::view-transition-new(crece){height:100%;object-fit:cover}
.g-lupa{display:flex;flex-wrap:wrap;justify-content:center;gap:1.5rem}
.g-lupa img{width:clamp(3.5rem,14vw,5.5rem);aspect-ratio:1;object-fit:cover;border-radius:min(var(--radio),18px);transform-origin:50% 100%;transform:scale(var(--aumento,1));transition:transform .12s ${CURVA}}
.g-enfoca.espera .palabra{opacity:0;filter:blur(8px)}
.g-enfoca.va .palabra{animation:enfoca .55s ${CURVA} backwards;animation-delay:calc(var(--turno)*45ms)}
@media(prefers-reduced-motion:no-preference){.js.mueve .g-funde.pasa img{transition:opacity 0s .45s}.js.mueve .g-funde.pasa img.va{transition:opacity .45s ${CURVA}}}
`;

/** La primera vez que una pieza se ve. `mueve` falta con «Ninguno» y `quieto`, con movimiento reducido. */
const COMUN = `var quieto=matchMedia("(prefers-reduced-motion: reduce)").matches||!document.documentElement.classList.contains("mueve");
function alVer(e,f){if(!("IntersectionObserver" in window))return;new IntersectionObserver(function(l,o){if(l.some(function(x){return x.isIntersecting})){o.disconnect();f();}},{threshold:.4}).observe(e);}
function control(t,nombre,f){var b=document.createElement("button");b.type="button";b.className="g-control";b.textContent=t;b.setAttribute("aria-label",nombre);b.addEventListener("click",f);return b;}
var ingles=/^en/.test(document.documentElement.lang);
function di(es,en){return ingles?en:es;}
`;

/** El código de cada pieza, por la clase que la marca: a la página sólo llega lo que usa. */
const CODIGO: Record<string, string> = {
  "g-cinta": `if(!quieto)document.querySelectorAll(".g-cinta").forEach(function(c){
var u=c.querySelector("ul");if(!u||!u.children.length)return;
c.classList.add("corre");
var ancho=u.offsetWidth;if(!ancho){c.classList.remove("corre");return;}
c.style.setProperty("--dura",Math.max(8,ancho/50)+"s");
for(var i=0,n=Math.min(12,Math.ceil(Math.max(innerWidth,1920)/ancho));i<n;i++){var k=u.cloneNode(true);k.setAttribute("aria-hidden","true");k.inert=true;c.append(k);}
var b=control("❚❚",di("Pausar el movimiento","Pause motion"),function(){var q=c.classList.toggle("quieta");b.textContent=q?"▶":"❚❚";b.setAttribute("aria-label",q?di("Seguir el movimiento","Resume motion"):di("Pausar el movimiento","Pause motion"));});
c.append(b);
});`,
  // Pasa una sola vez por todas y se queda en la última: algo que nunca para distrae de leer.
  "g-palabras": `if(!quieto)document.querySelectorAll(".g-palabras").forEach(function(c){
var p=c.querySelectorAll("b"),i=0;if(p.length<2)return;
c.classList.add("cambia");p[0].classList.add("va");
alVer(c,function(){var r=setInterval(function(){p[i].classList.remove("va");p[i].classList.add("ya");p[++i].classList.add("va");if(i===p.length-1)clearInterval(r);},1600);});
});`,
  "g-cifras": `if(!quieto)document.querySelectorAll(".g-cifras b").forEach(function(e){
var t=e.textContent,m=/\\d[\\d.,]*\\d|\\d/.exec(t);if(!m||e.children.length)return;
var fin=Number(m[0].replace(/\\D/g,"")),largo=m[0].replace(/\\D/g,"").length;if(!fin||largo>12)return;
function con(n){var d=String(n).padStart(largo,"0"),j=0,s=m[0].replace(/\\d/g,function(){return d[j++];});return t.slice(0,m.index)+s.replace(/^0[0.,]*(?=\\d)/,"")+t.slice(m.index+m[0].length);}
alVer(e,function(){var ini;e.style.minWidth=e.offsetWidth+"px";e.setAttribute("aria-label",t);e.setAttribute("role","text");
requestAnimationFrame(function paso(h){ini=ini||h;var a=Math.min(1,(h-ini)/900);e.textContent=a<1?con(Math.round(fin*(1-Math.pow(1-a,3)))):t;if(a<1)requestAnimationFrame(paso);else{e.style.minWidth="";e.removeAttribute("aria-label");e.removeAttribute("role");}});});
});`,
  "g-desliza": `document.querySelectorAll(".g-desliza").forEach(function(c){
if(c.scrollWidth<=c.clientWidth+4)return;
function ir(s){return function(){c.scrollBy({left:s*c.clientWidth*.8,behavior:quieto?"auto":"smooth"});};}
var a=control("←",di("Fotos anteriores","Previous photos"),ir(-1)),b=control("→",di("Más fotos","More photos"),ir(1)),f=document.createElement("div");
f.className="g-flechas";f.append(a,b);c.after(f);
function ver(){a.disabled=c.scrollLeft<4;b.disabled=c.scrollLeft>c.scrollWidth-c.clientWidth-4;}
c.addEventListener("scroll",ver,{passive:true});ver();
});`,
  // Cada foto se funde sobre la anterior, que sigue debajo hasta el final: así no se ve el fondo a mitad de camino.
  "g-funde": `document.querySelectorAll(".g-funde").forEach(function(c){
var p=c.querySelectorAll("img"),i=0;if(p.length<2)return;
function ver(n){i=(n+p.length)%p.length;p.forEach(function(x,j){x.classList.toggle("va",j===i);if(j===i)x.removeAttribute("aria-hidden");else x.setAttribute("aria-hidden","true");});}
c.classList.add("pasa");ver(0);
var f=document.createElement("div");f.className="g-flechas";
f.append(control("←",di("Foto anterior","Previous photo"),function(){ver(i-1);}),control("→",di("Foto siguiente","Next photo"),function(){ver(i+1);}));c.after(f);
});`,
  // La foto tocada es la misma que se ve grande: crece desde su lugar y al cerrar vuelve.
  "g-crece": `if(window.HTMLDialogElement){
var visor=document.createElement("dialog"),grande=document.createElement("img"),chica=null;visor.className="g-visor";
function pasar(de,a,f){if(quieto||!de.complete||!document.startViewTransition)return f();
de.style.viewTransitionName="crece";
var t=document.startViewTransition(function(){de.style.viewTransitionName="";f();a.style.viewTransitionName="crece";return Promise.race([a.decode().catch(function(){}),new Promise(function(ya){setTimeout(ya,150);})]);});
function fin(){a.style.viewTransitionName="";}t.ready.catch(function(){});t.finished.then(fin,fin);}
function cerrar(){if(visor.open)pasar(grande,chica,function(){visor.close();});}
visor.append(grande,control("✕",di("Cerrar","Close"),cerrar));document.body.append(visor);
visor.addEventListener("click",function(e){if(e.target===visor||e.target===grande)cerrar();});
visor.addEventListener("cancel",function(e){e.preventDefault();cerrar();});
document.querySelectorAll(".g-crece img").forEach(function(m){if(m.closest("a,button"))return;
function abrir(){chica=m;grande.src=m.currentSrc||m.src;grande.alt=m.alt;visor.setAttribute("aria-label",m.alt||di("Foto grande","Large photo"));pasar(m,grande,function(){visor.showModal();});}
m.tabIndex=0;m.setAttribute("role","button");m.setAttribute("aria-label",di("Ver grande","View larger")+(m.alt?": "+m.alt:""));
m.addEventListener("click",abrir);
m.addEventListener("keydown",function(e){if(e.key==="Enter"||e.key===" "){e.preventDefault();abrir();}});
});}`,
  "g-lupa": `if(!quieto&&matchMedia("(hover:hover) and (pointer:fine)").matches)document.querySelectorAll(".g-lupa").forEach(function(c){
var p=c.querySelectorAll("img");
function poner(x,y){p.forEach(function(m){var dx=x-(m.offsetLeft+m.offsetWidth/2),dy=y-(m.offsetTop+m.offsetHeight/2),k=Math.max(0,1-Math.sqrt(dx*dx+dy*dy)/(m.offsetWidth*2));m.style.setProperty("--aumento",(1+k*k*.45).toFixed(3));});}
c.style.position="relative";
c.addEventListener("pointermove",function(e){var r=c.getBoundingClientRect();poner(e.clientX-r.left,e.clientY-r.top);});
c.addEventListener("pointerleave",function(){poner(-1e4,-1e4);});
});`,
  "g-enfoca": `if(!quieto&&"IntersectionObserver" in window)document.querySelectorAll(".g-enfoca").forEach(function(e){
var t=e.textContent.trim().split(/\\s+/);if(e.children.length||t.length>24)return;
e.textContent="";t.forEach(function(x,i){var s=document.createElement("span");s.className="palabra";s.style.setProperty("--turno",i);s.textContent=x;e.append(i?" ":"",s);});
e.classList.add("espera");alVer(e,function(){e.classList.remove("espera");e.classList.add("va");});
});`,
  // Sólo dibuja cuando el puntero se mueve o los puntos vuelven a su sitio: en reposo no gasta nada.
  "g-puntos": `if(!quieto&&matchMedia("(hover:hover) and (pointer:fine)").matches)document.querySelectorAll(".g-puntos").forEach(function(s){
var c=document.createElement("canvas"),g=c.getContext("2d");if(!g)return;
c.setAttribute("aria-hidden","true");s.prepend(c);
var px=0,py=0,fuerza=0,meta=0,anda=false,w=0,h=0;
function medir(){var d=Math.min(2,devicePixelRatio||1);w=s.clientWidth;h=s.clientHeight;c.width=w*d;c.height=h*d;g.setTransform(d,0,0,d,0,0);dibujar();}
function dibujar(){g.clearRect(0,0,w,h);g.fillStyle=getComputedStyle(s).color;
for(var y=14;y<h;y+=28)for(var x=14;x<w;x+=28){var dx=x-px,dy=y-py,k=fuerza*Math.max(0,1-Math.sqrt(dx*dx+dy*dy)/150);
g.globalAlpha=.2+k*.5;g.beginPath();g.arc(x+dx*k*.18,y+dy*k*.18,1.3+k*2,0,6.3);g.fill();}}
function paso(){fuerza+=(meta-fuerza)*.14;if(Math.abs(meta-fuerza)<.01)fuerza=meta;dibujar();if(fuerza!==meta)requestAnimationFrame(paso);else anda=false;}
function pedir(){if(!anda){anda=true;requestAnimationFrame(paso);}}
s.addEventListener("pointermove",function(e){var r=s.getBoundingClientRect();px=e.clientX-r.left;py=e.clientY-r.top;meta=1;pedir();});
s.addEventListener("pointerleave",function(){meta=0;pedir();});
s.classList.add("lienzo");new ResizeObserver(medir).observe(s);
});`,
};

export function scriptEfectos(html: string): string {
  const usados = Object.entries(CODIGO).filter(([clase]) => new RegExp(`class="[^"]*\\b${clase}(?![\\w-])`).test(html));
  return usados.length ? `\n(function(){\n${COMUN}${usados.map(([, codigo]) => codigo).join("\n")}\n})();` : "";
}

/** El título de la portada, palabra por palabra: sólo si es texto simple y corto. Llega ya escapado. */
export const tituloPorPalabras = (cuerpo: string): string =>
  cuerpo.replace(/(<h1\b[^>]*>)([^<]+)(<\/h1>)/, (todo, abre: string, texto: string, cierra: string) => {
    const palabras = texto.trim().split(/\s+/);
    return palabras.length > 14 ? todo : abre + palabras.map((p, i) => `<span class="palabra" style="--turno:${i}">${p}</span>`).join(" ") + cierra;
  });

/** Piezas para arrastrar al diseño. Cada texto se edita en el lienzo, sin ajustes escondidos. */
export function bloquesConMovimiento(web: Web, esc: (t: string) => string): { id: string; nombre: string; categoria: string; html: string }[] {
  // Los textos de partida («Cuéntanos») no dicen nada en una cinta: sólo lo que la persona ya revisó.
  const dichos = web.secciones.flatMap((s) => (!s.borrador && (s.tipo === "beneficios" || s.tipo === "muestra") ? (s.datos.items ?? []) : [])).map((i) => i.titulo).filter(Boolean).slice(0, 8);
  const cinta = dichos.length > 2 ? dichos : ["Escribe aquí algo que haces", "Escribe aquí otra cosa", "Escribe aquí una más"];
  const ancho = (dentro: string) => `<section><div class="ancho">${dentro}</div></section>`;
  const b = (id: string, nombre: string, html: string) => ({ id: `geeper-${id}`, nombre, categoria: "Con movimiento", html });
  return [
    b("cinta", "Cinta de palabras que pasa", `<div class="g-cinta"><ul>${cinta.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div>`),
    b("palabras", "Título con palabras que cambian", ancho(`<h2>Escribe aquí el comienzo <span class="g-palabras"><b>una palabra</b> <b>otra palabra</b> <b>la última</b></span></h2>`)),
    b("cifras", "Números que suben", ancho(`<div class="g-cifras"><div><b>Escribe aquí tu número</b><p>Escribe aquí qué cuenta ese número.</p></div><div><b>Escribe aquí otro</b><p>Escribe aquí qué cuenta ese número.</p></div></div>`)),
    b("desliza", "Fotos que se deslizan", ancho(`<div class="g-desliza g-crece" role="region" aria-label="Fotos" tabindex="0">${`<img src="${esc(FOTO_RELLENO)}" alt="">`.repeat(5)}</div>`)),
    b("funde", "Fotos que se funden", ancho(`<div class="g-funde">${`<img src="${esc(FOTO_RELLENO)}" alt="">`.repeat(3)}</div>`)),
    b("crece", "Fotos que se agrandan al tocarlas", ancho(`<div class="g-fotos g-crece">${`<img src="${esc(FOTO_RELLENO)}" alt="">`.repeat(6)}</div>`)),
    b("lupa", "Fila que crece al pasar el ratón", ancho(`<div class="g-lupa">${`<img src="${esc(FOTO_RELLENO)}" alt="">`.repeat(6)}</div>`)),
    b("enfoca", "Título que se enfoca", ancho(`<h2 class="g-enfoca">Escribe aquí una frase corta que valga la pena leer</h2>`)),
    b("pila", "Tarjetas que se apilan", ancho(`<div class="g-pila">${["primer", "segundo", "tercer"].map((n) => `<article><h3>Escribe el ${n} punto</h3><p>Escribe aquí en una o dos líneas de qué se trata.</p></article>`).join("")}</div>`)),
    b("puntos", "Portada con puntos que responden", `<section class="g-puntos"><div class="ancho"><h1>${esc(web.negocio.nombre)}</h1><p class="g-bajada">${esc(web.negocio.descripcion || "Escribe aquí en una frase qué haces y para quién.")}</p></div></section>`),
  ];
}
