/**
 * La página de un producto de la persona, para Sites: se arma con lo que su repo dice de sí mismo (src/lib/productos.ts)
 * y lo que pidió en el texto. No agrega funciones, ejemplos ni contactos que nadie escribió.
 */
import { esc } from "../invitaciones/compilar";
import type { FichaRepo } from "../productos";
import type { Diseno } from "./diseno";

export type ProductoDeWeb = Pick<FichaRepo, "nombre" | "que" | "funciones" | "web">;

const ROTULOS = {
  es: { funciones: "Lo que hace", contacto: (n: string) => `Conoce ${n}`, escribir: "Escríbenos", visitar: (n: string) => `Ir a ${n}`, ver: "Ver lo que hace", asunto: (n: string) => `Quiero conocer ${n}` },
  en: { funciones: "What it does", contacto: (n: string) => `Get to know ${n}`, escribir: "Write to us", visitar: (n: string) => `Go to ${n}`, ver: "See what it does", asunto: (n: string) => `I want to know more about ${n}` },
};

/** Lo que el pedido dice del aspecto. */
function aspectoDe(texto: string) {
  const oscuro = /oscuro|oscura|dark/i.test(texto);
  const centrado = /centrad|centered/i.test(texto);
  const color = texto.match(/#[a-f\d]{6}\b/i)?.[0] ?? (oscuro ? "#64ead5" : "#ffc453");
  const rgb = [1,3,5].map(i => parseInt(color.slice(i,i+2),16));
  const contraste = rgb[0]! * .299 + rgb[1]! * .587 + rgb[2]! * .114 > 148 ? "#092136" : "#ffffff";
  return { oscuro, centrado, color, contraste };
}

function estilosProducto({ oscuro, centrado, color, contraste }: ReturnType<typeof aspectoDe>) {
  return `
.pd{--t:${oscuro?"#eff8ff":"#091c33"};--base:${oscuro?"#041324":"#faf9f5"};--suave:${oscuro?"#bacfdf":"#425369"};--linea:${oscuro?"#284256":"#d5d9dc"};--ac:${color};font:450 18px/1.55 "DM Sans",sans-serif;color:var(--t);background:var(--base);overflow:clip}
.pd :is(h1,h2,h3,p,ol){margin:0;padding:0;font-family:inherit;color:inherit}.pd :is(header,section,footer){width:min(1150px,90%);margin:auto}.pd :is(header,footer,nav,.pd-acciones){display:flex;align-items:center;justify-content:space-between;gap:24px}.pd :is(header,footer){min-height:86px;font-size:16px}.pd header{position:relative;z-index:1}.pd a{color:inherit;text-decoration:none}.pd a:hover{text-decoration:underline;text-underline-offset:5px}.pd .pd-nombre{font-size:30px;font-weight:800;letter-spacing:-.055em}
.pd .pd-hablar,.pd .pd-cta{display:inline-block;padding:13px 23px;border-radius:13px;background:var(--t);color:var(--base);font-weight:700}.pd .pd-cta{background:var(--ac);color:${contraste};font-size:18px}.pd section{padding:clamp(64px,8vw,120px) 0;border-top:1px solid var(--linea);scroll-margin:15px}
.pd h1,.pd h2{font-weight:${oscuro?520:720};text-wrap:balance;line-height:1.02;letter-spacing:-.055em}.pd h1{font-size:clamp(52px,6vw,90px)}.pd h2{font-size:clamp(38px,4.4vw,68px);max-width:19ch}.pd h3{font-size:26px;line-height:1.15;letter-spacing:-.03em}.pd p{color:var(--suave);font-size:clamp(18px,1.55vw,23px)}
.pd .pd-portada{min-height:78vh;display:grid;align-items:center;grid-template-columns:1fr;gap:clamp(38px,5vw,82px);border:none;padding-top:${centrado?"52px":"90px"};isolation:isolate;position:relative}.pd-portada:before{content:"";position:absolute;inset:-90px -50vw 0;z-index:-1;background:${oscuro?"radial-gradient(ellipse at 74% 62%,#0c4772,transparent 37%),linear-gradient(165deg,#041324 38%,#072947 75%,#041324)":"radial-gradient(ellipse at 50% 68%,#ffdf9f99,transparent 42%)"}}
.pd-portada>div:first-child>p{margin:26px 0 32px;max-width:47ch}.pd .pd-acciones{justify-content:flex-start;font-size:16px;font-weight:650;flex-wrap:wrap}
${centrado?".pd-portada>div:first-child{text-align:center}.pd-portada h1{max-width:21ch;margin:auto}.pd .pd-portada>div:first-child>p{margin-inline:auto}.pd .pd-acciones{justify-content:center}":""}
.pd-par{display:grid;grid-template-columns:1fr 1fr;align-items:start;gap:8%}.pd .pd-pasos{display:grid;grid-template-columns:repeat(3,1fr);list-style:none;gap:5%;margin-top:65px}.pd-pasos li{border-top:4px solid var(--ac);padding:24px 0}.pd li p{font-size:18px;margin-top:15px}.pd .pd-par ol{padding-left:24px}.pd .pd-par li{padding:20px 0;border-bottom:1px solid var(--linea)}.pd #contacto h2{margin-bottom:32px}.pd footer{border-top:1px solid var(--linea)}
@media(max-width:850px){.pd .pd-portada,.pd .pd-par,.pd .pd-pasos{grid-template-columns:1fr;gap:30px}.pd .pd-portada{padding-top:40px}.pd nav{display:none}.pd .pd-pasos{margin-top:40px}.pd .pd-acciones{gap:16px}.pd .pd-nombre{font-size:25px}.pd .pd-acciones a{font-size:16px}.pd footer{font-size:14px}.pd .pd-hablar{padding:10px 14px}.pd h1{font-size:clamp(42px,10vw,68px)}}
`;
}

/** null: el repo no dice qué es ni qué hace, así que no hay con qué armar su página. */
export function paginaProducto(p: ProductoDeWeb, texto: string, idioma = "es"): (Diseno & { nombre: string; descripcion: string }) | null {
  if (!p.que && !p.funciones.length) return null;
  const r = ROTULOS[idioma === "en" ? "en" : "es"];
  const nombre = esc(p.nombre);
  const frase = (campo: string) => texto.match(new RegExp("(?:" + campo + ")" + '\\s*(?:de portada)?\\s*[:=]?\\s*["“«]([^"”»]{1,150})["”»]', "i"))?.[1];
  const titulo = esc(frase("título|titular|headline|title") ?? p.nombre);
  const correo = texto.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i)?.[0];
  const destino = correo ? `mailto:${correo}?subject=${encodeURIComponent(r.asunto(p.nombre))}` : p.web;
  const boton = esc(frase("botón|cta|button") ?? (correo ? r.escribir : r.visitar(p.nombre)));
  const accion = destino ? `<a class="pd-cta" href="${esc(destino)}">${boton}</a>` : "";
  const funciones = p.funciones.slice(0, 6);
  const html = `<div class="pd" id="inicio">
  <header><a class="pd-nombre" href="#inicio">${nombre}</a>${funciones.length ? `<nav><a href="#funciones">${r.funciones}</a></nav>` : ""}${accion ? `<a class="pd-hablar" href="#contacto">${r.contacto(nombre)}</a>` : ""}</header>
  <main><section class="pd-portada"><div><h1>${titulo}</h1>${p.que ? `<p>${esc(p.que)}</p>` : ""}<div class="pd-acciones">${accion}${funciones.length ? `<a href="#funciones">${r.ver}</a>` : ""}</div></div></section>
  ${funciones.length ? `<section id="funciones"><h2>${r.funciones}</h2><ol class="pd-pasos">${funciones.map((f) => `<li><p>${esc(f)}</p></li>`).join("")}</ol></section>` : ""}
  ${accion ? `<section id="contacto"><h2>${r.contacto(nombre)}</h2>${accion}</section>` : ""}</main>
  <footer><a class="pd-nombre" href="#inicio">${nombre}</a></footer></div>`;
  return { nombre: p.nombre, descripcion: p.que, html, css: estilosProducto(aspectoDe(texto)), proyecto: {} };
}
