/** La hoja de estilos y el poco JavaScript del sitio. Sin dependencias, sin CDN, sin rastreadores. */
import { aHex, contraste, leerColor, ajustarHasta } from "../colores-marca";
import { esOscuro, legibleSobre, mezclar } from "./aspecto";
import { CSS_EFECTOS } from "./efectos";
import type { Tema } from "./catalogo";
import { cssVariantes } from "./variantes";
import { cssMalla, tenir, tonosMalla } from "./malla";

const BLANCO = { r: 255, g: 255, b: 255 };
const NEGRO = { r: 10, g: 10, b: 12 };

/** Colores del negocio sobre el estilo, con contraste AA para botones y enlaces. */
export function acentos(tema: Tema, color: string | undefined): { acento: string; sobreAcento: string; enlace: string } {
  if (tema.propio) return { acento: tema.propio.boton, sobreAcento: tema.propio.sobreBoton, enlace: ajustarHasta(tema.acento, tema.fondo, 4.5) ?? tema.acento };
  const c = (color && leerColor(color)) || leerColor(tema.acento)!;
  const elegido = aHex(c);
  // Un color casi igual al fondo del estilo dejaría un botón que no se ve.
  const acento = contraste(leerColor(tema.fondo)!, c) < 1.2 ? ajustarHasta(elegido, tema.fondo, 3) ?? elegido : elegido;
  const sobre = contraste(BLANCO, leerColor(acento)!) >= contraste(NEGRO, leerColor(acento)!) ? BLANCO : NEGRO;
  return { acento, sobreAcento: aHex(sobre), enlace: ajustarHasta(acento, tema.fondo, 4.5) ?? acento };
}

/** Los colores de la franja que contrasta: la banda de la marca o del estilo o, si no, la tinta como fondo. */
function franjaOscura(t: Tema): string {
  const oscuro = esOscuro(t.fondo);
  const fondo = t.propio && esOscuro(t.propio.banda) ? t.propio.banda : t.banda ?? (oscuro ? t.superficie : t.tinta);
  const tinta = !esOscuro(fondo) ? t.fondo : oscuro ? t.tinta : mezclar(fondo, "#ffffff", 0.96);
  // En una franja clara de un estilo oscuro, los botones toman el fondo del estilo.
  const luz = esOscuro(fondo) ? ajustarHasta(t.acento, fondo, 4.5) ?? t.acento : t.fondo;
  return `--fondo:${fondo};--superficie:${mezclar(fondo, tinta, 0.07)};--tinta:${tinta};--tenue:${ajustarHasta(mezclar(tinta, fondo, 0.25), fondo, 4.5) ?? tinta};--borde:${mezclar(fondo, tinta, 0.18)};--acento:${luz};--sobre-acento:${legibleSobre(luz)};--enlace:${luz};--luz:${luz}`;
}

/** Las secciones que pinta Geeper: letra grande, mucho aire y fondos que se alternan. Sin brillos ni adornos: el color va en lo que se toca. */
function hojaSecciones(t: Tema): string {
  const peso = t.propio?.peso ?? t.peso ?? 700;
  return `.sec{--carta:var(--superficie);background:var(--fondo);color:var(--tinta);padding-block:clamp(4.5rem,10vw,8.5rem);scroll-margin-top:4rem}
.sec.f-alterna{--carta:var(--fondo);background:var(--superficie)}
.sec.f-oscura{${franjaOscura(t)};background:var(--fondo)}
.sec .ancho,.menu .ancho,.pie .ancho{width:min(74rem,100% - 2.5rem)}
.sec h1,.sec h2,.sec .fila-muestra h3{font-weight:${peso};letter-spacing:-.03em;text-wrap:balance}
.sec h1{font-size:clamp(2.6rem,6.6vw,5.5rem);line-height:1.02}
.sec h1.largo{font-size:clamp(2.1rem,4.7vw,3.9rem);line-height:1.08}
.sec h2{font-size:clamp(2rem,4.8vw,3.7rem);line-height:1.06;margin:0}
.sec h3{font-size:1.25rem;line-height:1.25;letter-spacing:-.01em}
.sec p{text-wrap:pretty}
.sec .bajada{color:var(--tenue);font-size:clamp(1.08rem,1.5vw,1.25rem);max-width:42rem;margin:1.25rem 0 0}
.cab{max-width:48rem;margin-bottom:clamp(2.5rem,5vw,4.25rem)}
.sec .ojo{color:var(--tenue);font-size:.9rem;font-weight:500;margin:0 0 1.1rem;border:0}
.boton.hueco{background:none;color:var(--tinta);box-shadow:inset 0 0 0 1.5px color-mix(in srgb,var(--tinta) 45%,transparent)}
.botones{display:flex;flex-wrap:wrap;gap:.75rem;margin-top:2.25rem}
.foto img{width:100%;height:auto;max-height:46rem;object-fit:contain}
.dibujo{display:none;aspect-ratio:5/4;--hairline-stroke:1.2;--hairline-plate:var(--fondo);--hairline-hi:var(--enlace);--hairline-edge:color-mix(in srgb,var(--tinta) 62%,var(--fondo));--hairline-mid:color-mix(in srgb,var(--tinta) 38%,var(--fondo));--hairline-lo:color-mix(in srgb,var(--tinta) 20%,var(--fondo))}
.js .dibujo{display:block}
.sec.portada{padding-block:clamp(4rem,9vw,8rem)}
@media(min-width:48rem){.portada:not(.con-foto,.con-telon){display:grid;align-items:center;min-height:min(100svh - 6rem,52rem)}.portada:not(.con-foto,.con-telon) h1:not(.largo){font-size:clamp(3.4rem,8.4vw,7.2rem)}}
.con-telon{position:relative;isolation:isolate;min-height:min(86vh,54rem);display:grid;align-items:center}
.con-telon::after{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(90deg,color-mix(in srgb,var(--fondo) 70%,transparent),transparent 75%),linear-gradient(transparent 55%,var(--fondo))}
.telon{position:absolute;inset:0;z-index:-2;width:100%;height:100%;object-fit:cover}
.portada-centrada .dicho{text-align:center;max-width:60rem;margin-inline:auto}
.portada-centrada .botones{justify-content:center}
.portada-centrada .bajada{margin-inline:auto}
.portada-centrada .foto{width:min(62rem,100%);margin:clamp(2.5rem,5vw,4rem) auto 0}
.portada-centrada .dibujo{width:min(34rem,100%);margin-top:clamp(1rem,3vw,2rem)}
.portada-lateral h1{max-width:15ch}.portada-lateral h1.largo{max-width:24ch}
@media(min-width:60rem){.portada-lateral.con-foto .aparece{display:grid;grid-template-columns:1.05fr 1fr;gap:4rem;align-items:center}.portada-lateral.con-foto h1{font-size:clamp(2.6rem,5vw,4.5rem)}.portada-lateral.con-foto h1.largo{font-size:clamp(2rem,3.4vw,3.1rem)}}
@media(max-width:60rem){.portada-lateral .foto{margin-top:2.5rem}.portada-lateral .dibujo{margin-top:.5rem}}
.sec .tarjetas{grid-template-columns:repeat(auto-fit,minmax(min(17rem,100%),1fr));gap:1rem}
.sec .tarjetas>li{background:var(--carta);border:1px solid var(--borde);border-radius:min(var(--radio),18px);padding:clamp(1.5rem,2.5vw,2.25rem)}
.sec .tarjetas h3{margin-bottom:.6rem}
@media(min-width:48rem){:is(.sec,body) .mosaico{grid-template-columns:repeat(5,1fr)}:is(.sec,body) .mosaico>li{grid-column:span 2;display:flex;flex-direction:column;justify-content:flex-end;min-height:13rem}:is(.sec,body) .mosaico>li:is(:nth-child(4n+1),:nth-child(4n)){grid-column:span 3}:is(.sec,body) .mosaico>li:last-child:nth-child(odd){grid-column:1/-1;min-height:0}}
:is(.sec,body) .mosaico>li:is(:nth-child(4n+1),:nth-child(4n)) h3{font-family:var(--titulos);font-weight:${peso};font-size:clamp(1.45rem,2.6vw,2.1rem);line-height:1.12;letter-spacing:-.02em}
:is(.sec,body) .mosaico>li:first-child{background:var(--acento);color:var(--sobre-acento);border-color:transparent}
:is(.sec,body) .mosaico>li:first-child p{color:inherit}
.sec .lista{border-bottom:1px solid var(--borde)}
.sec .lista li{padding-block:clamp(1.75rem,3.5vw,3rem)}
.sec .lista h3{font-family:var(--titulos);font-weight:${peso};font-size:clamp(1.45rem,2.6vw,2.1rem);line-height:1.15;letter-spacing:-.02em;margin:0 0 .75rem}
@media(min-width:48rem){.sec .lista li{grid-template-columns:1fr 1.15fr;gap:4rem}}
.pasos ol{list-style:none;counter-reset:paso}
.pasos li{counter-increment:paso;position:relative}
.pasos li p{color:var(--tenue)}
.pasos-fila ol{display:grid;gap:2.5rem 2rem;grid-template-columns:repeat(auto-fit,minmax(min(14rem,100%),1fr))}
.pasos-fila li{border-top:1px solid var(--borde);padding-top:1.5rem}
.pasos-fila li::before{content:counter(paso);display:grid;place-items:center;width:2.4rem;height:2.4rem;border-radius:50%;background:var(--tinta);color:var(--fondo);font:600 1rem var(--texto);margin-bottom:1.25rem}
.pasos-vertical li{border-left:1px solid var(--borde);padding:0 0 clamp(2.5rem,5vw,4.5rem) 2.25rem}
.pasos-vertical li:last-child{border-color:transparent;padding-bottom:0}
.pasos-vertical li::before{content:"";position:absolute;left:-.34rem;top:.65rem;width:.65rem;height:.65rem;border-radius:50%;background:var(--luz)}
.pasos-vertical h3{font-family:var(--titulos);font-weight:${peso};font-size:clamp(1.5rem,2.8vw,2.3rem);line-height:1.12;letter-spacing:-.02em;margin-bottom:.75rem}
@media(min-width:60rem){.pasos-vertical .aparece,.preguntas .aparece{display:grid;grid-template-columns:1fr 1.15fr;gap:5rem;align-items:start}.pasos-vertical .cab,.preguntas .cab{position:sticky;top:7rem;margin:0}}
.fila-muestra{display:grid;gap:2rem;align-items:center}
.fila-muestra+.fila-muestra{margin-top:clamp(4rem,9vw,8rem)}
.fila-muestra .cab{margin:0}
.fila-muestra h3{font-family:var(--titulos);font-size:clamp(2rem,4.2vw,3.3rem);line-height:1.06}
.fila-muestra .dicho>p:not(.bajada):not(.ojo){color:var(--tenue);margin-top:1rem}
.fila-muestra .foto img{max-height:36rem}
@media(min-width:60rem){.fila-muestra:not(.sin-foto){grid-template-columns:1fr 1.25fr;gap:5rem}.fila-muestra:not(.sin-foto):nth-of-type(even) .dicho{order:2}.fila-muestra:not(.sin-foto):nth-of-type(even){grid-template-columns:1.25fr 1fr}}
.sueltos{margin-top:clamp(3rem,6vw,5rem)}
.sec .sueltos{grid-template-columns:repeat(auto-fit,minmax(min(20rem,100%),1fr))}
.sec .sueltos p{color:var(--tenue)}
.etiquetas{display:flex;flex-wrap:wrap;gap:.5rem;margin-top:1.5rem}
.etiquetas li{border:1px solid var(--borde);background:var(--carta);border-radius:min(var(--radio),999px);padding:.4rem .9rem;font-size:.95rem}
.detalle-columnas .grupos{columns:4 15rem;column-gap:2.5rem}
.detalle-columnas .grupos>div{break-inside:avoid;padding-bottom:2.25rem}
.detalle h3{font-size:1.1rem;margin-bottom:.6rem}
.renglones li{color:var(--tenue);font-size:.98rem;line-height:1.45;padding-block:.3rem}
.detalle-etiquetas .grupos{display:grid;gap:2.25rem}
.detalle-etiquetas .etiquetas{margin-top:.5rem}
.planes{display:grid;gap:1rem;align-items:stretch;grid-template-columns:repeat(auto-fit,minmax(min(16rem,100%),1fr))}
.planes>li{background:var(--carta);border:1px solid var(--borde);border-radius:min(var(--radio),18px);padding:1.75rem;display:flex;flex-direction:column;align-items:flex-start}
.planes>li.destacado{border:2px solid var(--acento)}
.planes h3{font-size:1.3rem;margin-bottom:0}
.planes .precio{font:${Math.max(peso, 500)} clamp(1.9rem,3vw,2.5rem)/1.1 var(--titulos);letter-spacing:-.03em;color:var(--tinta);margin-block:1rem .25rem}
.precio small{font:400 1rem var(--texto);letter-spacing:0;color:var(--tenue)}
.planes p{color:var(--tenue);font-size:.98rem;margin-top:.5rem}
.planes .boton{align-self:stretch;text-align:center;margin-top:1.5rem;padding-inline:1rem}
.incluye{margin-top:1.5rem;width:100%}
.incluye li{position:relative;padding:.4rem 0 .4rem 1.6rem;font-size:.96rem;line-height:1.4}
.incluye li::before{content:"";position:absolute;left:.15rem;top:.72rem;width:.7rem;height:.38rem;border:solid var(--enlace);border-width:0 0 2px 2px;transform:rotate(-45deg)}
.sec.preguntas .ancho{max-width:none}
.sec .pregunta{padding-block:1.35rem}
.sec summary{list-style:none;display:flex;justify-content:space-between;gap:1.5rem;font-size:1.12rem}
.sec summary::-webkit-details-marker{display:none}
.sec summary::after{content:"+";font-size:1.5rem;line-height:1;color:var(--tenue)}
.sec details[open] summary::after{content:"–"}
.sec.llamado h2{font-size:clamp(2.4rem,6.4vw,5rem);max-width:16ch;margin-inline:auto}
.sec.llamado p{color:var(--tenue);font-size:1.15rem;max-width:40rem;margin:1.5rem auto 0}
.sec.llamado .boton{margin-top:2.25rem}
.sec.llamado-tarjeta .cuadro{background:var(--carta);border-radius:min(var(--radio),24px)}
.pie .ancho{align-items:start}
@media(min-width:48rem){.pie-minimo .ancho{display:flex;flex-wrap:wrap;justify-content:space-between;gap:1.5rem 3rem}.pie-minimo .ancho>div:first-child{flex:1 1 20rem;max-width:32rem}.pie-minimo .ancho>ul{margin-top:.4rem}}
@media(max-width:40rem){.pie-minimo .ancho>ul{flex-direction:column}}
${t.rasgos ?? ""}
`;
}

export function hojaEstilos(base: Tema, color: string | undefined): string {
  const t = tenir(base, color);
  const a = acentos(t, color);
  const malla = t.malla ? tonosMalla(t, a.acento) : null;
  if (malla) a.enlace = malla.enlace;
  return `:root{--fondo:${t.fondo};--superficie:${t.superficie};--tinta:${t.tinta};--tenue:${t.tenue};--borde:${t.borde};--acento:${a.acento};--sobre-acento:${a.sobreAcento};--enlace:${a.enlace};--luz:${t.propio ? t.acento : a.acento};--radio:${t.radio};--titulos:"${t.titulos}",system-ui,sans-serif;--texto:"${t.texto}",system-ui,sans-serif}
*{box-sizing:border-box;margin:0;padding:0}
html,body{overflow-x:clip}
html{scroll-behavior:smooth;-webkit-text-size-adjust:100%}
body{background:var(--fondo);color:var(--tinta);font:400 1.0625rem/1.6 var(--texto);overflow-wrap:anywhere}
img{max-width:100%;display:block}
a{color:var(--enlace)}
a:focus-visible,button:focus-visible,summary:focus-visible{outline:3px solid var(--enlace);outline-offset:3px}
h1,h2,h3{font-family:var(--titulos);line-height:1.15;text-wrap:balance}
h1{font-size:clamp(2.2rem,8vw,4.5rem);font-weight:700}
h2{font-size:clamp(1.6rem,5vw,2.5rem);font-weight:700;margin-bottom:1.5rem}
h3{font-size:1.15rem;font-weight:600;margin-bottom:.35rem}
ul{list-style:none}
.ancho{width:min(68rem,100% - 2.5rem);margin-inline:auto}
section{padding-block:clamp(3.5rem,9vw,7rem)}
.boton{display:inline-block;background:var(--acento);color:var(--sobre-acento);font-weight:600;text-decoration:none;padding:.85rem 1.6rem;border-radius:var(--radio);transition:transform .15s cubic-bezier(.23,1,.32,1)}
.boton.chico{padding:.5rem 1rem;font-size:.95rem}
@media(hover:hover) and (pointer:fine){.boton:hover{transform:translateY(-2px)}}
.boton:active{transform:scale(.98)}
.menu{position:sticky;top:0;z-index:10;background:var(--fondo);border-bottom:1px solid var(--borde)}
.fila{display:flex;align-items:center;justify-content:space-between;gap:1rem;flex-wrap:wrap;padding-block:.75rem}
.marca{display:flex;align-items:center;gap:.6rem;color:var(--tinta);text-decoration:none;font:700 1.15rem var(--titulos);min-width:0}
.marca img{width:40px;height:40px;object-fit:contain}
.marca-ancha img{width:auto;height:36px;max-width:min(180px,50vw)}
.menu nav{display:flex;flex-wrap:wrap;align-items:center;gap:.35rem 1.25rem}
.menu nav a:not(.boton){color:var(--tinta);text-decoration:none;font-size:.95rem;padding-block:.35rem}
.menu .abrir{display:none;background:none;border:1px solid var(--borde);color:var(--tinta);font:inherit;padding:.4rem .9rem;border-radius:var(--radio);cursor:pointer}
.js .menu-pantalla .abrir{display:block}
.js .menu-pantalla nav{display:none}
.js .menu-pantalla.abierto .abrir{position:fixed;top:.75rem;right:1.25rem;z-index:22}
.js .menu-pantalla.abierto nav{display:flex;position:fixed;inset:0;z-index:21;flex-direction:column;justify-content:center;background:var(--fondo);gap:1.25rem;overflow-y:auto;padding:4rem 1.25rem}
.menu-pantalla.abierto nav a:not(.boton){font:700 clamp(1.8rem,7vw,3rem) var(--titulos)}
@media(max-width:40rem){.menu-simple:not(:has(.abrir)) nav a:not(.boton){display:none}.menu-simple .marca{flex:1 1 9rem;font-size:1rem}.menu-simple .boton{font-size:.85rem}}
.tarjetas{display:grid;gap:1.25rem;grid-template-columns:repeat(auto-fit,minmax(min(15rem,100%),1fr))}
.tarjetas>li{background:var(--fondo);border:1px solid var(--borde);border-radius:var(--radio);padding:1.5rem}
.lista li{border-top:1px solid var(--borde);padding-block:1.25rem}
@media(min-width:48rem){.lista li{display:grid;grid-template-columns:1fr 2fr;gap:2rem}}
.tarjetas p,.lista p,.pregunta p{color:var(--tenue)}
.pregunta{border-bottom:1px solid var(--borde);padding-block:1rem}
summary{cursor:pointer;font-weight:600}
details p{margin-top:.5rem}
.llamado{text-align:center}
.llamado p{margin-bottom:1.5rem}
.llamado-tarjeta .cuadro{background:var(--superficie);border:1px solid var(--borde);border-radius:var(--radio);padding:clamp(2rem,6vw,4rem) 1.25rem}
.pie{border-top:1px solid var(--borde);padding-block:2.5rem;color:var(--tenue);font-size:.95rem}
.pie p{margin-top:.5rem}
.pie ul{display:flex;flex-wrap:wrap;gap:.35rem 1.25rem;margin-top:1rem}
.pie-columnas .ancho{display:grid;gap:2rem;grid-template-columns:repeat(auto-fit,minmax(min(14rem,100%),1fr))}
.pie-columnas ul{display:block;margin-top:0}
.pie-columnas li{margin-bottom:.35rem}
.objeto{text-align:center}
.objeto .fijo{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1rem;padding-inline:1.25rem}
.objeto h2{margin:0}
.objeto img{width:min(30rem,100%);max-height:60vh;object-fit:contain}
.js .objeto.gira{height:300vh;padding:0}
.js .objeto.gira .fijo{padding-top:4.5rem;position:sticky;top:0;height:100vh;height:100svh}
.js.mueve .aparece{opacity:0;transform:translateY(1.25rem);transition:opacity .5s cubic-bezier(.23,1,.32,1),transform .5s cubic-bezier(.23,1,.32,1)}
.js.mueve .aparece.visto{opacity:1;transform:none}
@supports(animation-timeline:view()){@media(prefers-reduced-motion:no-preference){.js.hondo .aparece{opacity:1;transform:none;transition:none;transform-origin:50% 100%;animation:llega linear both;animation-timeline:view();animation-range:entry 0% entry 90%}.js.hondo section:first-of-type .aparece{animation:none}}}
@keyframes llega{from{opacity:.2;transform:perspective(60rem) translateY(3rem) translateZ(-14rem) rotateX(14deg)}to{opacity:1;transform:none}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}.js.mueve .aparece{opacity:1;transform:none;transition:none}.boton{transition:none}}
${malla ? cssMalla(malla.tonos) : ""}${cssVariantes(t, a.acento)}${hojaSecciones(t)}${CSS_EFECTOS}`;
}

/** Todo es un extra: sin JavaScript la página se lee entera. */
export const SCRIPT = `(function(){
var raiz=document.documentElement;
var quieto=matchMedia("(prefers-reduced-motion: reduce)").matches;
var observa="IntersectionObserver" in window;
var abrir=document.querySelector(".menu .abrir"),menu=abrir&&abrir.closest(".menu"),resto=document.querySelectorAll("main,.pie");
function poner(abierto){menu.classList.toggle("abierto",abierto);abrir.setAttribute("aria-expanded",String(abierto));abrir.textContent=abierto?"Cerrar":"Menú";document.body.style.overflow=abierto?"hidden":"";resto.forEach(function(e){e.inert=abierto;});}
if(abrir){
abrir.addEventListener("click",function(){poner(!menu.classList.contains("abierto"));});
menu.querySelector("nav").addEventListener("click",function(e){if(e.target.closest("a"))poner(false);});
addEventListener("keydown",function(e){if(e.key==="Escape"&&menu.classList.contains("abierto")){poner(false);abrir.focus();}});
addEventListener("resize",function(){if(menu.classList.contains("abierto")&&getComputedStyle(abrir).display==="none")poner(false);});
}
var piezas=document.querySelectorAll(".aparece");
if(observa){var ver=new IntersectionObserver(function(l){l.forEach(function(x){if(x.isIntersecting){x.target.classList.add("visto");ver.unobserve(x.target);}});},{rootMargin:"0px 0px -5% 0px"});piezas.forEach(function(p){ver.observe(p);});}
else piezas.forEach(function(p){p.classList.add("visto");});
document.querySelectorAll(".objeto").forEach(function(sec){
var urls=JSON.parse(sec.getAttribute("data-imagenes")||"[]"),img=sec.querySelector("img");
if(quieto||!observa||urls.length<2)return;
sec.classList.add("gira");
var cargadas=false;
new IntersectionObserver(function(l,o){if(l[0].isIntersecting&&!cargadas){cargadas=true;urls.forEach(function(u){new Image().src=u;});o.disconnect();}},{rootMargin:"100% 0px"}).observe(sec);
var pendiente=false;
function girar(){pendiente=false;var r=sec.getBoundingClientRect(),t=r.height-innerHeight;if(t<=0)return;var p=Math.min(1,Math.max(0,-r.top/t)),u=urls[Math.round(p*(urls.length-1))];if(img.getAttribute("src")!==u)img.setAttribute("src",u);}
addEventListener("scroll",function(){if(!pendiente){pendiente=true;requestAnimationFrame(girar);}},{passive:true});
girar();
});
document.querySelectorAll("[data-cuenta]").forEach(function(c){
var fin=new Date(c.getAttribute("data-cuenta")).getTime(),reloj;
if(isNaN(fin))return;
function poner(k,v){var e=c.querySelector('[data-u="'+k+'"]');if(e)e.textContent=v<10?"0"+v:String(v);}
function paso(){var r=Math.max(0,fin-Date.now()),s=Math.floor(r/1000);
poner("d",Math.floor(s/86400));poner("h",Math.floor(s%86400/3600));poner("m",Math.floor(s%3600/60));poner("s",s%60);
if(r<=0){clearInterval(reloj);var t=c.getAttribute("data-fin");if(t){c.textContent=t;c.classList.add("g-cuenta-fin");}}}
reloj=setInterval(paso,1000);paso();
});
})();`;
