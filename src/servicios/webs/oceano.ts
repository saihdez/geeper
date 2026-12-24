import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";

// Sólo se permite el paquete revisado del propietario, nunca JS de una URL
// ni de los medios editables. Incluye los cinco GLB para funcionar en file://.
const FIRMA = "4feb563a77bf85b6f45e49f90281c60d86cdf74cc4f571df1bfed0de8905fc9a";

async function motor() {
  const js = await readFile(path.join(process.cwd(), ".archify", "dimerso-escena", "motor.js"), "utf8").catch(() => "");
  return createHash("sha256").update(js).digest("hex") === FIRMA ? js : "";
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

export async function incluirOceano(p: { cuerpo: string; script: string }) {
  if (!p.cuerpo.includes("data-gw-oceano")) return;
  const js = await motor();
  if (js) p.script += "\n;(function(){\n" + js + "\n" + INICIAR + "\n})();";
}

// El encuadre depende del alto real de la réplica y de sus puntos de anclaje.
// No se guardan coordenadas de una captura ni tiempos de reproducción.
const INICIAR = String.raw`
const canvas = document.querySelector("canvas[data-gw-oceano]");
const parte = nombre => document.querySelector('[data-gw-dive="' + nombre + '"]');
const stage = parte("stage"), hero = parte("hero"), ascent = parte("ascent");
if (!canvas || !hero || !stage || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
if (!window.WebGL2RenderingContext) return;
function luz() {
  const ahora = new Date();
  const hora = (ahora.getUTCHours() + 18) % 24 + ahora.getUTCMinutes()/60;
  return Math.max(0, Math.sin(Math.PI * (hora - 5.5) / 13));
}
const escena = GeeperDive.createDiveScene(canvas, {
  tier: innerWidth < 700 || navigator.hardwareConcurrency <= 4 || navigator.deviceMemory <= 4 ? "lite" : "full",
  sun: luz(),
  onDropped: () => hero.nextElementSibling?.scrollIntoView({behavior:"smooth"}),
  onHoverMark: activo => { hero.style.cursor = activo ? "pointer" : "auto"; },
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
stage.addEventListener("pointermove", e => escena.setPointer(...punto(e)), {passive:true});
stage.addEventListener("pointerleave", () => escena.setPointer(null, null));
stage.addEventListener("click", e => {
  if (!e.target.closest("a,button,input,textarea,select")) escena.click(...punto(e), e.pointerType === "touch");
});
parte("diveButton")?.addEventListener("click", () => escena.drop(true));
canvas.dataset.ready = "true";
`;
