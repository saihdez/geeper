import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

// Sólo se permite el paquete revisado del propietario, nunca JS de una URL
// ni de los medios editables. Incluye los cinco GLB para funcionar en file://.
const FIRMA = "4feb563a77bf85b6f45e49f90281c60d86cdf74cc4f571df1bfed0de8905fc9a";

const OCEANO = "a2c9efe4b930e1682a72b9c5a8df24e9ee915e273554e68cbcc3376f194c574e";
const CIELO = "ca5a6ce727d680d331cc433666f503feddcc188841c7dbc56f639e3b807d6c35";
const FAUNA = "834dd772f29c359f8bb85fbf6699d71b93d69a5ef240be9024d8acbedbeaa733";
const SUBMARINO = "f4754ed67fa476cb9ccb89e79ee8e797aec43f5b8918aeb70deb551fb6ead736";
const HALLAZGOS = "360bf394e1e85ca3908d5a07a58e7e287d36bee91b18e3a89f1a3426a9784474";

async function motor(archivo = "motor.js", firma = FIRMA) {
  const js = await readFile(path.join(process.cwd(), ".archify", "dimerso-escena", archivo), "utf8").catch(() => "");
  return createHash("sha256").update(js).digest("hex") === firma ? js : "";
}

export async function admiteOceano(url: string, nodos: { tag: string; marca: string }[]) {
  const u = new URL(url);
  return ["https://www.dimerso.com", "https://dimerso.com"].includes(u.origin)
    && /^\/(es|en)\/?$/.test(u.pathname)
    && nodos.some(n => n.tag === "canvas" && n.marca.includes("DiveStage_canvas__"))
    && nodos.some(n => n.marca.includes("DiveStage_stage__"))
    && nodos.some(n => n.marca.includes("DiveStage_hero__"))
    && !!(await motor());
}

export function marcarOceano(marca: string, ascenso: boolean) {
  const parte = /\bDiveStage_(stage|hero|markAnchor|waterAnchor|diveButton)__/.exec(marca)?.[1];
  return parte ? ' data-gw-dive="' + parte + '"' : ascenso ? ' data-gw-dive="ascent"' : "";
}

export function pieDimerso(cuerpo: string) {
  return cuerpo.includes('id="gw-mxd-footer"') &&
    (cuerpo.includes("data-gw-idioma=") || cuerpo.includes('href="mailto:hola@dimerso.com"'));
}

export const esOceanoInterior = (cuerpo: string) => cuerpo.includes('id="gw-ocean-title"');
export const leerOceanoInterior = () => motor("oceano.js", OCEANO);
export const esContacto = (cuerpo: string) => cuerpo.includes('id="gw-dimerso-contact-form"');
export const leerCielo = () => motor("cielo.js", CIELO);
export const conFauna = (cuerpo: string) => cuerpo.includes('id="gw-ai-how"') || cuerpo.includes('id="gw-about-founder"');
export const leerFauna = () => motor("fauna.js", FAUNA);
export const esServicios = (cuerpo: string) => cuerpo.includes('id="gw-services-title"');
export const leerSubmarino = () => motor("submarino.js", SUBMARINO);
export const leerHallazgos = () => motor("hallazgos.js", HALLAZGOS);

export async function incluirOceano(p: { cuerpo: string; script: string }) {
  if (!p.cuerpo.includes("data-gw-oceano")) {
    if (pieDimerso(p.cuerpo)) {
      if (conFauna(p.cuerpo)) p.script += "\n;" + await leerFauna();
      if (esServicios(p.cuerpo)) p.script += "\n;" + await leerSubmarino();
      if (esContacto(p.cuerpo)) p.script += "\n;" + await leerCielo();
      if (esOceanoInterior(p.cuerpo)) p.script += "\n;" + await leerOceanoInterior();
      p.script += "\n;" + await leerHallazgos();
    }
    return;
  }
  const [js, mar] = await Promise.all([motor(), leerHallazgos()]);
  p.script += "\n;(function(){\n" + mar + "\n" + (js ? js + "\n" + INICIAR : "") + "\n})();";
}

// El encuadre depende del alto real de la réplica y de sus puntos de anclaje.
// No se guardan coordenadas de una captura ni tiempos de reproducción.
const INICIAR = String.raw`
const canvas = document.querySelector("canvas[data-gw-oceano]");
const parte = nombre => document.querySelector('[data-gw-dive="' + nombre + '"]');
const stage = parte("stage"), hero = parte("hero"), ascent = parte("ascent");
if (!canvas || !hero || !stage || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
// Algunos navegadores exponen la interfaz aun con la aceleración desactivada.
// Crear el contexto con las mismas opciones que reutilizará el renderizador.
const lite = innerWidth < 700 || navigator.hardwareConcurrency <= 4 || navigator.deviceMemory <= 4;
try {
  if (!canvas.getContext("webgl2", { antialias: !lite, alpha: false, powerPreference: "high-performance" })) return;
} catch { return; }
function luz() {
  const ahora = new Date();
  const hora = (ahora.getUTCHours() + 18) % 24 + ahora.getUTCMinutes()/60;
  return Math.max(0, Math.sin(Math.PI * (hora - 5.5) / 13));
}
const mar = typeof GeeperMar === "undefined" ? null : GeeperMar;
let animal = null, arrastre = null, ignorarHasta = 0;
const escena = GeeperDive.createDiveScene(canvas, {
  tier: lite ? "lite" : "full",
  sun: luz(),
  onCreature: id => mar?.discover(id),
  onHoverCreature: sobre => { if (!animal && mar) stage.style.cursor = sobre ? "pointer" : ""; },
  onDropped: () => hero.nextElementSibling?.scrollIntoView({behavior:"smooth"}),
  onHoverMark: activo => {
    hero.style.cursor = activo ? "pointer" : "auto";
    hero.dispatchEvent(new CustomEvent("gw-marca", {detail:activo}));
  },
});
const movil = matchMedia("(max-width:640px), (max-aspect-ratio:4/5)");
const agarre = document.createElement("div");
agarre.style.cssText = "position:fixed;inset:0 0 46%;z-index:50;touch-action:none;cursor:grab";
agarre.setAttribute("aria-hidden", "true");
const fondo = canvas.parentElement;
fondo.setAttribute("data-gw-agua", "");
const estilos = document.createElement("style");
estilos.textContent = '[data-gw-encuentro] > :is(section,div):not([data-gw-agua],[data-gw-agarre]){opacity:.08!important;pointer-events:none!important}[data-gw-encuentro] [data-depth-rail]{visibility:hidden}';
document.head.append(estilos);
agarre.setAttribute("data-gw-agarre", "");
function encuadrar() {
  escena.setCreatureFrame(movil.matches ? .46 - 72/innerHeight : .12, movil.matches ? .78 : 0);
  const tocar = !!animal && animal !== "plankton" && movil.matches;
  stage.toggleAttribute("data-gw-encuentro", tocar);
  if (tocar && !agarre.isConnected) stage.append(agarre);
  if (!tocar) agarre.remove();
}
if (mar) addEventListener(mar.CARD_EVENT, e => {
  const id = e.detail?.id;
  animal = ["humpback","dolphin","sailfish","hammerhead","olive-ridley","plankton"].includes(id) ? id : null;
  encuadrar();
  escena.holdCreature(animal);
  stage.style.cursor = animal ? "grab" : "";
});
let inicio, alto, bajada, subida, fin;
function mover() {
  const y = scrollY - inicio;
  escena.setDepth(y / bajada);
  escena.setJourney((y - bajada) / Math.max(1, subida - bajada), (y - subida) / Math.max(1, fin - subida));
  escena.setActive(y < alto && !document.hidden);
}
function medir() {
  const c = canvas.getBoundingClientRect(), s = stage.getBoundingClientRect();
  if (!c.width || !c.height) return;
  escena.resize(canvas.clientWidth, canvas.clientHeight);
  const agua = parte("waterAnchor");
  const a = (agua?.offsetWidth ? agua : parte("markAnchor"))?.getBoundingClientRect();
  if (a?.height) escena.setFloatAnchor(2*(a.left + a.width/2 - c.left)/c.width - 1,
    1 - 2*(a.top - s.top + a.height/2)/c.height, a.height/c.height);
  inicio = s.top + scrollY;
  alto = stage.offsetHeight;
  bajada = Math.max(1, hero.offsetHeight * 1.15);
  fin = Math.max(bajada + 1, alto - innerHeight);
  subida = ascent ? Math.min(fin - 1, Math.max(bajada, ascent.offsetTop - innerHeight * 1.1)) : fin - 1;
  encuadrar();
  mover();
}
medir();
const observer = new ResizeObserver(medir);
[canvas, stage, hero, parte("markAnchor"), parte("waterAnchor")].filter(Boolean).forEach(el => observer.observe(el));
addEventListener("scroll", mover, {passive:true});
addEventListener("resize", medir);
document.addEventListener("visibilitychange", mover);
setInterval(() => escena.setSun(luz()), 60000);
function punto(e) {
  const c = canvas.getBoundingClientRect();
  return [2*(e.clientX-c.left)/c.width-1, 1-2*(e.clientY-c.top)/c.height];
}
const controles = "a,button,input,textarea,select,label";
stage.addEventListener("pointerdown", e => {
  if (!animal || e.button !== 0 || arrastre || e.target.closest(controles)) return;
  if (e.pointerType !== "mouse" && e.target !== agarre) return;
  arrastre = {id:e.pointerId,x:e.clientX,y:e.clientY,total:0};
  stage.setPointerCapture(e.pointerId);
  document.documentElement.dataset.holding = "";
  stage.style.cursor = "grabbing";
  e.preventDefault();
});
stage.addEventListener("pointermove", e => {
  if (!arrastre) {
    if (e.pointerType === "mouse") escena.setPointer(...punto(e));
    return;
  }
  if (arrastre.id !== e.pointerId) return;
  const dx=e.clientX-arrastre.x, dy=e.clientY-arrastre.y;
  arrastre.x=e.clientX; arrastre.y=e.clientY;
  arrastre.total += Math.abs(dx)+Math.abs(dy);
  escena.turnCreature(dx*2*Math.PI/innerWidth,dy*Math.PI/innerHeight);
}, {passive:true});
function soltar(e) {
  if (arrastre?.id !== e.pointerId) return;
  if (arrastre.total > 4) ignorarHasta = performance.now()+250;
  arrastre = null;
  delete document.documentElement.dataset.holding;
  stage.style.cursor = animal ? "grab" : "";
}
for (const tipo of ["pointerup","pointercancel","lostpointercapture"]) stage.addEventListener(tipo, soltar);
stage.addEventListener("pointerleave", () => escena.setPointer(null, null));
stage.addEventListener("click", e => {
  if (performance.now() >= ignorarHasta && e.target !== agarre && !e.target.closest(controles)) escena.click(...punto(e), e.pointerType === "touch");
});
parte("diveButton")?.addEventListener("click", () => escena.drop(true));
canvas.dataset.ready = "true";
`;
