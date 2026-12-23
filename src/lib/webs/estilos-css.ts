/** La hoja de estilos y el poco JavaScript del sitio. Sin dependencias, sin CDN, sin rastreadores. */
import { aHex, contraste, leerColor, ajustarHasta } from "../colores-marca";
import type { Tema } from "./catalogo";

const BLANCO = { r: 255, g: 255, b: 255 };
const NEGRO = { r: 10, g: 10, b: 12 };

/** Colores del negocio sobre el estilo, con contraste AA para botones y enlaces. */
export function acentos(tema: Tema, color: string | undefined): { acento: string; sobreAcento: string; enlace: string } {
  if (tema.propio) return { acento: tema.propio.boton, sobreAcento: tema.propio.sobreBoton, enlace: ajustarHasta(tema.acento, tema.fondo, 4.5) ?? tema.acento };
  const c = (color && leerColor(color)) || leerColor(tema.acento)!;
  const acento = aHex(c);
  const sobre = contraste(BLANCO, c) >= contraste(NEGRO, c) ? BLANCO : NEGRO;
  return { acento, sobreAcento: aHex(sobre), enlace: ajustarHasta(acento, tema.fondo, 4.5) ?? acento };
}

/** Lo que distingue la página de una marca: su peso de letra, la portada sin filete y el cierre con su color. */
function hojaMarca(t: Tema, p: NonNullable<Tema["propio"]>): string {
  const banda = leerColor(p.banda)!;
  const tinta = aHex(contraste(BLANCO, banda) >= contraste(NEGRO, banda) ? BLANCO : NEGRO);
  const realce = leerColor(t.acento)!;
  // El botón puede ser una píldora; una tarjeta con esa forma se come su texto.
  return `.tarjetas li,.llamado-tarjeta .cuadro{border-radius:min(var(--radio),16px)}
h1,h2{font-weight:${p.peso};letter-spacing:-.02em}
.portada-lateral .ancho{border-left:0;padding-left:0}
.portada .sobretitulo{display:inline-block;color:var(--tinta);border-bottom:3px solid ${t.acento}}
.llamado-banda{background:${p.banda};color:${tinta}}
.llamado-banda .boton{background:${t.acento};color:${aHex(contraste(BLANCO, realce) >= contraste(NEGRO, realce) ? BLANCO : NEGRO)}}
`;
}

export function hojaEstilos(t: Tema, color: string | undefined): string {
  const a = acentos(t, color);
  return `:root{--fondo:${t.fondo};--superficie:${t.superficie};--tinta:${t.tinta};--tenue:${t.tenue};--borde:${t.borde};--acento:${a.acento};--sobre-acento:${a.sobreAcento};--enlace:${a.enlace};--radio:${t.radio};--titulos:"${t.titulos}",system-ui,sans-serif;--texto:"${t.texto}",system-ui,sans-serif}
*{box-sizing:border-box;margin:0;padding:0}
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
.boton{display:inline-block;background:var(--acento);color:var(--sobre-acento);font-weight:600;text-decoration:none;padding:.85rem 1.6rem;border-radius:var(--radio);transition:transform .15s ease-out}
.boton.chico{padding:.5rem 1rem;font-size:.95rem}
@media(hover:hover){.boton:hover{transform:translateY(-2px)}}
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
@media(max-width:40rem){.menu-simple nav a:not(.boton){display:none}.menu-simple .marca{flex:1 1 9rem;font-size:1rem}.menu-simple .boton{font-size:.85rem}}
.portada-centrada{text-align:center}
.portada .sobretitulo{color:var(--enlace);font-weight:600;margin-bottom:1rem}
.portada .bajada{color:var(--tenue);font-size:1.2rem;max-width:38rem;margin-block:1.25rem 2rem}
.portada-centrada .bajada{margin-inline:auto}
.portada-lateral h1{max-width:16ch}
.portada-lateral .ancho{border-left:6px solid var(--acento);padding-left:clamp(1.25rem,4vw,3rem)}
.beneficios{background:var(--superficie)}
.tarjetas{display:grid;gap:1.25rem;grid-template-columns:repeat(auto-fit,minmax(min(15rem,100%),1fr))}
.tarjetas li{background:var(--fondo);border:1px solid var(--borde);border-radius:var(--radio);padding:1.5rem}
.lista li{border-top:1px solid var(--borde);padding-block:1.25rem}
@media(min-width:48rem){.lista li{display:grid;grid-template-columns:1fr 2fr;gap:2rem}}
.tarjetas p,.lista p,.pregunta p{color:var(--tenue)}
.preguntas .ancho{max-width:46rem}
.pregunta{border-bottom:1px solid var(--borde);padding-block:1rem}
summary{cursor:pointer;font-weight:600}
details p{margin-top:.5rem}
.llamado{text-align:center}
.llamado p{margin-bottom:1.5rem}
.llamado-banda{background:var(--acento);color:var(--sobre-acento)}
.llamado-banda .boton{background:var(--sobre-acento);color:var(--acento)}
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
.js .objeto.gira .fijo{position:sticky;top:0;height:100vh}
.js.mueve .aparece{opacity:0;transform:translateY(1.25rem);transition:opacity .5s ease-out,transform .5s ease-out}
.js.mueve .aparece.visto{opacity:1;transform:none}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}.js.mueve .aparece{opacity:1;transform:none;transition:none}.boton{transition:none}}
${t.propio ? hojaMarca(t, t.propio) : ""}`;
}

/** Todo es un extra: sin JavaScript la página se lee entera. */
export const SCRIPT = `(function(){
var raiz=document.documentElement;
var quieto=matchMedia("(prefers-reduced-motion: reduce)").matches;
var observa="IntersectionObserver" in window;
var menu=document.querySelector(".menu-pantalla"),abrir=menu&&menu.querySelector(".abrir");
function poner(abierto){menu.classList.toggle("abierto",abierto);abrir.setAttribute("aria-expanded",String(abierto));abrir.textContent=abierto?"Cerrar":"Menú";document.body.style.overflow=abierto?"hidden":"";}
if(abrir){
abrir.addEventListener("click",function(){poner(!menu.classList.contains("abierto"));});
menu.querySelector("nav").addEventListener("click",function(e){if(e.target.closest("a"))poner(false);});
addEventListener("keydown",function(e){if(e.key==="Escape"&&menu.classList.contains("abierto")){poner(false);abrir.focus();}});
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
