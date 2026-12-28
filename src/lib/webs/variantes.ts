/**
 * Versiones de menú, llamado y pie que se suman a las de partida, y cuál le toca a cada negocio. Las ideas salen de
 * mirar galerías (navbar.gallery, cta.gallery, footer.design); los diseños son de Geeper (docs/PLAN-WEBS.md). Puro.
 */
import { sorteo } from "./catalogo";
import { contactos } from "./contacto";
import { contraste, leerColor } from "../colores-marca";
import { mezclar } from "./aspecto";
import type { Tema } from "./catalogo";
import type { IdObjetivo, IdTipo, NegocioWeb } from "./esquema";

/** Más largo, el nombre gigante del pie saldría chico. */
const NOMBRE_CORTO = 16;

/** La versión de partida: siempre la misma para un negocio, distinta entre negocios, y sólo si sus datos la llenan. */
export function varianteInicial(tipo: IdTipo, n: NegocioWeb, objetivo?: IdObjetivo): string | undefined {
  const una = (opciones: string[]) => opciones[sorteo(n.nombre + tipo) % opciones.length];
  if (tipo === "portada" && objetivo === "lanzamiento") return "luz";
  if (tipo === "menu") return una(["simple", "flotante", "centrado"]);
  if (tipo === "pie") return n.nombre.length <= NOMBRE_CORTO ? una(["gigante", "columnas"]) : "columnas";
  if (tipo === "llamado") return contactos(n).length > 1 ? "contactos" : una(["banda", "tarjeta"]);
  return undefined;
}

/** Cuánto ocupa un nombre, en veces el tamaño de su letra: una «M» pide el triple que una «i». */
export const anchoNombre = (t: string): number =>
  Math.max(2, Number([...t].reduce((a, c) => a + (/[MW@%]/.test(c) ? 1 : /[ijlIt.,:;'’!| ]/.test(c) ? 0.36 : /[mw]/.test(c) ? 0.92 : /[\p{Lu}\d&]/u.test(c) ? 0.78 : /[\u0000-\u024f]/.test(c) ? 0.6 : 1), 0).toFixed(2)));

/** Letras de título más anchas o angostas que las demás; medido en el navegador con nombres reales. */
const ANCHO_LETRA: Record<string, number> = { Syne: 1.18, "Young Serif": 1.12, "Saira Condensed": 0.72 };

/** El tono más vivo de la portada «Luz» que todavía deja leer el texto encima (4,5:1). */
export function tonoLuz(t: Pick<Tema, "fondo" | "tinta" | "tenue">, acento: string): string {
  const seLee = (c: string) => [t.tinta, t.tenue].every((x) => contraste(leerColor(x)!, leerColor(c)!) >= 4.5);
  for (const parte of [0.45, 0.35, 0.25, 0.18, 0.12, 0.07]) {
    const c = mezclar(t.fondo, acento, parte);
    if (seLee(c)) return c;
  }
  return t.fondo;
}

/** Va antes de los rasgos de cada estilo, para que el estilo pueda cambiarlo. */
export const cssVariantes = (t: Tema, acento: string) => `.menu nav+.boton{flex:none}
.menu-simple nav{margin-left:auto}
.menu.abierto{-webkit-backdrop-filter:none;backdrop-filter:none}
@media(min-width:48.01rem){
.menu-centrado .fila{display:grid;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr)}
.menu-centrado .fila>.boton{justify-self:end}
.menu-centrado .marca{grid-column:2}
}
.menu-flotante{top:.75rem;margin-top:.75rem;background:none;border:0}
.menu.menu-flotante .fila{background:var(--fondo);border:1px solid var(--borde);border-radius:min(var(--radio),1.75rem);padding:.6rem .7rem .6rem 1.15rem;box-shadow:0 12px 32px -18px color-mix(in srgb,var(--tinta) 45%,transparent)}
.menu-flotante nav{margin-left:auto}
@media(max-width:48rem){
.menu:has(.abrir) .fila{flex-wrap:nowrap;gap:.6rem}
.menu:has(.abrir) .marca{flex:1 1 0;font-size:1rem}
.menu:has(.abrir) .fila>.boton{font-size:.85rem;padding:.8rem .9rem;line-height:1.2}
html:not(.js) .menu:has(.abrir) .fila{flex-wrap:wrap}
.js .menu-plegable .abrir{display:block;position:relative;flex:none;width:2.75rem;height:2.75rem;padding:0;font-size:0}
.menu-plegable .abrir::before,.menu-plegable .abrir::after{content:"";position:absolute;left:.75rem;right:.75rem;top:calc(50% - 1px);height:2px;background:currentColor;transform:translateY(-.25rem);transition:transform .2s cubic-bezier(.23,1,.32,1)}
.menu-plegable .abrir::after{transform:translateY(.25rem)}
.menu-plegable.abierto .abrir::before{transform:rotate(45deg)}
.menu-plegable.abierto .abrir::after{transform:rotate(-45deg)}
.js .menu-plegable nav{display:none}
.js .menu-plegable.abierto .abrir{position:fixed;top:.75rem;right:1.25rem;z-index:22}
.js .menu-plegable.abierto nav{display:flex;position:fixed;inset:0;z-index:21;flex-flow:column;align-items:flex-start;justify-content:center;gap:.75rem;margin:0;background:var(--fondo);overflow-y:auto;padding:5rem 1.5rem 3rem}
.js .menu-plegable.abierto nav a{font:700 clamp(1.8rem,8vw,2.6rem)/1.2 var(--titulos)}
}
@media(prefers-reduced-motion:reduce){.menu-plegable .abrir::before,.menu-plegable .abrir::after{transition:none}}
.franja{background:var(--acento);color:var(--sobre-acento);text-align:center;font-weight:600;font-size:.95rem;line-height:1.4;padding:.6rem 1.25rem}
.portada-luz{position:relative;isolation:isolate;overflow:clip;background:var(--fondo)}
.portada-luz::before{content:"";position:absolute;inset:-30%;z-index:-1;pointer-events:none;background:radial-gradient(closest-side,${tonoLuz(t, acento)},transparent) 25% 30%/60% 70% no-repeat,radial-gradient(closest-side,${tonoLuz(t, acento)},transparent) 85% 75%/55% 65% no-repeat}
@media(prefers-reduced-motion:no-preference){.js.mueve .portada-luz::before{animation:amanece 4.5s cubic-bezier(.23,1,.32,1) backwards}}
@keyframes amanece{from{opacity:0;transform:translateY(14%) scale(.8) rotate(-8deg)}}
.opiniones-tarjetas .dichos{columns:3 18rem;column-gap:1rem}
.dichos figure{break-inside:avoid;background:var(--carta);border:1px solid var(--borde);border-radius:min(var(--radio),18px);padding:clamp(1.5rem,2.5vw,2.25rem);margin-bottom:1rem}
.dichos figcaption{margin-top:1.25rem;font-weight:600}
.dichos small{display:block;font-weight:400;font-size:.92rem;color:var(--tenue)}
.opiniones-grande .dichos{display:grid;gap:clamp(3rem,6vw,5rem)}
.opiniones-grande figure{background:none;border:0;padding:0;margin:0;max-width:60rem}
.opiniones-grande blockquote{font:600 clamp(1.5rem,3.2vw,2.5rem)/1.25 var(--titulos);letter-spacing:-.015em}
.personas{display:grid;gap:2.5rem 1.5rem;grid-template-columns:repeat(auto-fill,minmax(min(15rem,100%),1fr))}
.sec .personas .foto img{height:auto;width:100%;aspect-ratio:4/5;max-height:none;object-fit:cover;border-radius:min(var(--radio),18px)}
.personas .foto{margin-bottom:1rem}
.personas p{color:var(--tenue)}
.personas .inicial{display:grid;aspect-ratio:4/5;place-items:center;font:600 3.5rem/1 var(--titulos);color:var(--tinta);border:1px solid var(--borde);border-radius:min(var(--radio),18px)}
.equipo-renglones .personas{gap:0;grid-template-columns:1fr}
.equipo-renglones li{display:flex;align-items:center;gap:1.5rem;border-top:1px solid var(--borde);padding-block:1.25rem}
.equipo-renglones .foto{flex:none;width:5.5rem;margin:0}
.sec.equipo-renglones .personas .foto img,.equipo-renglones .inicial{aspect-ratio:1}
@media(max-width:560px){.equipo-tarjetas .personas{grid-template-columns:1fr 1fr;gap:2rem 1rem}}
.equipo-renglones .inicial{font-size:2rem}
.sec .g-fotos:has(>img:only-child){grid-template-columns:1fr}
.sec.aliados .cab{margin-bottom:2rem}
.sec.aliados h2{font-size:clamp(1.3rem,2.4vw,1.75rem)}
.nombres{display:flex;flex-wrap:wrap;align-items:center;gap:1.25rem 3rem;font:600 clamp(1.15rem,2.4vw,1.7rem)/1.3 var(--titulos)}
:is(.nombres,.g-cinta) li{display:flex;align-items:center}
:is(.nombres,.g-cinta) img{height:2.5rem;width:auto;max-width:11rem;object-fit:contain}
.horario{display:grid;max-width:34rem}
.horario div{display:flex;flex-wrap:wrap;justify-content:space-between;gap:.25rem 1.5rem;border-top:1px solid var(--borde);padding-block:.9rem}
.horario div:last-child{border-bottom:1px solid var(--borde)}
.horario dt{font-weight:600}
.horario dd{color:var(--tenue);font-variant-numeric:tabular-nums}
.lugar .direccion{font:600 clamp(1.25rem,2.4vw,1.75rem)/1.35 var(--titulos);margin-bottom:1.5rem}
@media(min-width:60rem){.lugar .partes{display:grid;grid-template-columns:1fr 1fr;gap:5rem;align-items:start}}
@media(max-width:59.99rem){.lugar .partes{display:grid;gap:2.5rem}}
.vias a{display:grid;gap:.15rem;padding:1.15rem 0;border-top:1px solid var(--borde);color:var(--tinta);text-decoration:none;font:600 clamp(1.15rem,2vw,1.5rem)/1.3 var(--titulos)}
.vias li:last-child a{border-bottom:1px solid var(--borde)}
.vias small{font:400 .9rem var(--texto);color:var(--tenue)}
@media(hover:hover) and (pointer:fine){.vias a:hover{color:var(--enlace)}}
.sec.llamado.llamado-contactos{text-align:left}
.sec.llamado.llamado-contactos .cuadro{display:grid;gap:3rem}
.sec.llamado.llamado-contactos :is(h2,p){margin-inline:0}
@media(min-width:60rem){.sec.llamado.llamado-contactos .cuadro{grid-template-columns:1.2fr 1fr;gap:5rem;align-items:center}}
.pie-gigante .datos{display:grid;gap:2rem;grid-template-columns:repeat(auto-fit,minmax(min(14rem,100%),1fr))}
.pie-gigante .datos ul{display:block;margin-top:0}
.pie-gigante .datos li{margin-bottom:.35rem}
.pie-gigante{padding-bottom:1.5rem}
.pie-gigante .ancho{container-type:inline-size}
.pie .enorme{margin-top:clamp(2.5rem,7vw,5rem);font:700 min(calc(100cqi/(var(--letras)*${ANCHO_LETRA[t.titulos] ?? 1.04})),22rem)/1.1 var(--titulos);letter-spacing:-.03em;white-space:nowrap;color:var(--tinta)}
`;
