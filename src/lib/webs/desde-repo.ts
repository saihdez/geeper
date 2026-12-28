import { esc } from "../invitaciones/compilar";
import { temaDe } from "./catalogo";
import type { Diseno } from "./diseno";
import type { Web } from "./esquema";
import type { ContenidoRepo, PedidoRepo } from "./contenido-repo";

// Sólo fuentes locales de la base. No arrastrar el sitio anterior, sus enlaces o estilos globales.
function tipografia(css: string) {
  const fuentes = new Set<string>();
  let familia = "";
  let reglas = "";
  for (const [bloque] of css.matchAll(/@font-face\s*\{[^{}]+\}/gi)) {
    const nombre = bloque.match(/font-family:\s*["']?([\w -]{1,60})["']?\s*;/i)?.[1];
    const archivo = bloque.match(/url\(["']?medios\/([\w-]+\.woff2?)["']?\)/i)?.[1];
    if (!nombre || !archivo || fuentes.size >= 12) continue;
    familia ||= nombre;
    if (nombre !== familia) continue;
    fuentes.add(archivo);
    const peso = bloque.match(/font-weight:\s*(\d{3}(?: \d{3})?)/)?.[1] ?? "400";
    const rango = bloque.match(/unicode-range:\s*([a-f0-9u+?, -]+);/i)?.[1];
    reglas += `@font-face{font-family:Producto;src:url("medios/${archivo}");font-weight:${peso};font-display:swap;${rango ? "unicode-range:"+rango+";" : ""}}`;
  }
  return { fuentes, reglas };
}

export function portadaRepo(base: Web, diseno: Diseno | null, pedido: PedidoRepo, contenido: ContenidoRepo) {
  const tema = temaDe(base);
  const { fuentes, reglas } = tipografia(diseno?.css ?? "");
  const mar = !!diseno?.html.includes("data-gw-oceano");
  const color = base.negocio.color || tema.acento;
  const nombre = esc(pedido.nombre);
  const accion = pedido.correo ? `<a class="rp-accion" href="mailto:${esc(pedido.correo)}?subject=${encodeURIComponent("Quiero conocer "+pedido.nombre)}">Solicitar una demo ↗</a>` : "";
  const tarjetas = contenido.funciones.map((f,i) => `<article><small>0${i+1}</small><h3>${esc(f.titulo)}</h3><p>${esc(f.texto)}</p></article>`).join("");
  const preguntas = contenido.preguntas.map(f => `<details><summary>${esc(f.titulo)}</summary><p>${esc(f.texto)}</p></details>`).join("");
  const reserva = pedido.repo === "booka" && /reserva|cita/i.test(JSON.stringify(contenido));
  const demo = reserva ? `<aside class="rp-demo">
    <small>Prueba la agenda · Ejemplo</small>
    <h3>Elige tu hora</h3>
    <p>Corte de pelo · 45 min</p>
    <div role="group" aria-label="Horas de ejemplo">${["09:00", "11:30", "14:00", "16:15"].map((hora,i) =>
      `<label><input type="radio" name="turno" ${i===1?"checked":""} /><span>${hora}</span></label>`).join("")}</div>
    <p>Simulación sin reserva real</p>
  </aside>` : "";
  const html = `<div class="rp" id="inicio" ${mar ? 'data-gw-dive="stage"' : ""}>
  ${mar ? '<canvas data-gw-oceano="" aria-hidden="true"></canvas><span data-gw-dive="markAnchor" aria-hidden="true"></span>' : ""}
  <nav><a href="#inicio"><strong>${nombre}</strong></a><a href="#funciones">Funciones</a><a href="#preguntas">Preguntas</a>${accion}</nav>
  <main>
    <section class="rp-portada" data-gw-dive="hero">
      <div class="rp-intro"><small>${esc(contenido.publico)}</small>
      <h1>${esc(contenido.titulo)}</h1>
      <p>${esc(contenido.descripcion)}</p>
      <div>${accion}<a href="#funciones">Explorar ${nombre} ↓</a></div></div>${demo}
    </section>
    <section id="funciones"><small>${nombre} en acción</small><h2>Cómo funciona</h2><div class="rp-lista">${tarjetas}</div></section>
    <section id="preguntas" data-gw-dive="ascent"><h2>Preguntas frecuentes</h2>${preguntas}</section>
  </main>
  <footer><strong>${nombre}</strong>${accion}<a href="#inicio">Volver arriba ↑</a></footer></div>`;
  const css = reglas + `
.rp{--papel:${mar?"#07132d":tema.fondo};--tinta:${mar?"#f5f8ff":tema.tinta};--acento:${color};--linea:color-mix(in srgb,var(--tinta) 20%,transparent);background:var(--papel);color:var(--tinta);isolation:isolate;position:relative;font-family:Producto,"${tema.texto}",sans-serif;overflow-wrap:anywhere}
.rp [data-gw-dive="markAnchor"]{position:absolute;left:-200vw;height:2px;width:2px}
.rp canvas{position:fixed;inset:0;width:100%;height:100dvh;pointer-events:none;z-index:-2}
.rp:before{content:"";position:absolute;inset:0;z-index:-1;background:${mar?"linear-gradient(95deg,#061330df,transparent 92%),linear-gradient(transparent 15%,#06133088 40%)":"radial-gradient(ellipse at 85% 5%,color-mix(in srgb,var(--acento) 20%,transparent),transparent 33%)"}}
.rp :is(nav,section,footer){width:min(90%,1240px);margin:auto;scroll-margin-top:6rem}
.rp :is(nav,footer,.rp-intro>div){display:flex;align-items:center;gap:clamp(16px,3vw,42px);flex-wrap:wrap}
.rp :is(nav,footer){padding:24px 0;border-bottom:1px solid var(--linea)}
.rp nav{position:relative;z-index:2}
.rp :is(nav>a:first-child,footer strong){font-size:1.55rem;margin-right:auto;letter-spacing:-.045em}
.rp a{color:inherit;text-decoration:none;font-weight:600}
.rp a:hover{text-decoration:underline;text-underline-offset:5px}
.rp .rp-accion{padding:.9em 1.45em;border-radius:40px;background:var(--tinta);color:var(--papel)}
.rp section{padding:clamp(68px,10vw,156px) 0}
.rp .rp-portada{min-height:88svh;display:flex;flex-direction:column;justify-content:center;align-items:${mar?"flex-start":"center"};text-align:${mar?"left":"center"}}
.rp-intro>div{justify-content:${mar?"flex-start":"center"}}
.rp .rp-portada:has(.rp-demo){display:grid;grid-template-columns:minmax(0,1fr) minmax(320px,34%);gap:5%;align-items:center;text-align:left}
.rp .rp-portada:has(.rp-demo) .rp-intro>div{justify-content:flex-start}
.rp .rp-demo{padding:clamp(24px,3vw,42px);background:#f6f9ff;color:#0a1a36;border-radius:28px;box-shadow:0 24px 90px #03112a33}
.rp .rp-demo h3{margin:1.2em 0 0}
.rp .rp-demo div{display:grid;grid-template-columns:1fr 1fr;gap:.65rem;margin:1.8rem 0}
.rp .rp-demo label{position:relative;cursor:pointer}
.rp .rp-demo input{position:absolute;opacity:0}
.rp .rp-demo span{display:block;text-align:center;border-radius:12px;padding:14px 0;border:1px solid #c8d5e9;font-weight:600}
.rp .rp-demo input:checked+span{background:#143667;color:white}
.rp .rp-demo input:focus-visible+span{outline:3px solid #4085ec;outline-offset:2px}
.rp .rp-demo p:last-child{font-size:.9rem;margin:0}
@media(max-width:850px){.rp .rp-portada:has(.rp-demo){grid-template-columns:1fr;gap:40px}}
.rp :is(h1,h2,h3){font-family:Producto,"${tema.titulos}",sans-serif;color:inherit;line-height:1.04;letter-spacing:-.048em;margin:.35em 0;text-wrap:balance}
.rp h1{font-size:clamp(2.6rem,6vw,6.9rem);max-width:17ch;font-weight:600}
.rp h2{font-size:clamp(2.1rem,4vw,4rem);margin-bottom:.85em}
.rp h3{font-size:clamp(1.5rem,2vw,2rem);margin-top:1.5em}
.rp p{font:inherit;line-height:1.55;max-width:54ch;opacity:.9;margin:.65em 0}
.rp .rp-portada p{font-size:clamp(1.15rem,1.55vw,1.45rem);margin-bottom:2rem}
.rp small{display:flex;align-items:center;gap:.8em;font-size:.82rem;letter-spacing:.05em;font-weight:600}
.rp small:before{content:"";width:.65em;height:.65em;background:var(--acento);border-radius:50%;box-shadow:0 0 15px var(--acento)}
.rp-lista{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:1rem}
.rp article{border:1px solid var(--linea);border-radius:${tema.radio};padding:clamp(23px,3vw,40px);background:color-mix(in srgb,var(--papel) 86%,var(--acento) 6%);backdrop-filter:blur(14px)}
.rp details{padding:1.4em 0;border-top:1px solid var(--linea)}
.rp summary{cursor:pointer;font-size:clamp(1.2rem,2vw,1.65rem)}
.rp footer{border-top:1px solid var(--linea);padding-bottom:4rem}
@media(max-width:650px){.rp nav{font-size:.91rem}.rp nav .rp-accion{display:none}.rp .rp-intro>div{justify-content:center}.rp .rp-portada{min-height:78svh}}
@media(prefers-reduced-motion:no-preference){.rp article,.rp .rp-accion{transition:transform .25s ease}.rp article:hover,.rp .rp-accion:hover{transform:translateY(-4px)}}
`;
  return { fuentes, diseno: { proyecto: {}, html, css } };
}
