/**
 * Saltos de la página: carga cada pantalla con conexión lenta y sin caché, a ancho de teléfono y de
 * escritorio, y apunta todo lo que se mueve solo (al cargar y después de abrir menús y desplegables).
 * Graba un video por pantalla con lo movido marcado en rojo y escribe un informe.
 *
 *   GEEPER_URL=http://127.0.0.1:3311 pnpm tsx scripts/ui/saltos.ts <carpeta> <etiqueta> [ruta…]
 *
 * Úsalo contra una instancia de prueba (CLAUDE.md «Probar sin tocar los datos reales»): los flujos abren
 * menús y desplegables, nunca envían un formulario. Para comparar antes y después, corre el mismo archivo
 * con otra etiqueta. SALTOS_SOLO=1 mide sólo las rutas que se le pasan; SALTOS_VISITAS=2 abre cada pantalla
 * una vez antes de medirla (la segunda visita: Geeper pinta de entrada lo último que vio).
 */
import fs from "node:fs";
import path from "node:path";
import { chromium, type Page } from "playwright-core";
import { rutaChrome } from "../../src/lib/navegador";

const BASE = process.env.GEEPER_URL ?? "http://127.0.0.1:3310";
const RUTAS = ["/", "/nuevo", "/clips", "/anuncios", "/anuncios/nueva", "/anuncios/plantillas", "/avatares", "/cuentas", "/escenas-3d",
  "/invitaciones", "/invitaciones/nueva", "/juegos", "/juegos/consola", "/media", "/negocios", "/plantillas", "/programas",
  "/resultados", "/shady", "/sistema", "/sistema/web", "/trabajos", "/webs", "/webs/nueva", "/workflows"];

type Rect = { x: number; y: number; width: number; height: number };
type Salto = { t: number; valor: number; trasToque: boolean; fase: string; fuentes: { nodo: string; tocable: boolean; de: Rect; a: Rect }[] };

// Corre dentro de la página, antes que cualquier script suyo. Nombra lo movido por etiqueta, id y clases
// (nunca por su texto: lo que se ve en pantalla lo escribió la persona).
const OBSERVADOR = `(() => {
  window.__saltos = []; window.__fase = "carga";
  const nombre = (n) => { if (!n) return "?"; const e = n.nodeType === 1 ? n : n.parentElement; if (!e) return "?";
    const uno = (x) => x.tagName.toLowerCase() + (x.id ? "#" + x.id : "") + [...x.classList].slice(0, 3).map((c) => "." + c).join("");
    const p = []; let x = e; for (let i = 0; i < 3 && x && x !== document.documentElement; i++, x = x.parentElement) p.unshift(uno(x)); return p.join(" > "); };
  const r = (q) => ({ x: Math.round(q.x), y: Math.round(q.y), width: Math.round(q.width), height: Math.round(q.height) });
  const marcar = (q) => { const d = document.createElement("div");
    d.style.cssText = "position:fixed;z-index:2147483647;pointer-events:none;border:3px solid red;box-sizing:border-box;transition:opacity .4s ease .7s;left:" + q.x + "px;top:" + q.y + "px;width:" + q.width + "px;height:" + q.height + "px";
    (document.body || document.documentElement).appendChild(d); requestAnimationFrame(() => { d.style.opacity = "0"; }); setTimeout(() => d.remove(), 1300); };
  new PerformanceObserver((lista) => { for (const e of lista.getEntries()) {
    window.__saltos.push({ t: Math.round(e.startTime), valor: e.value, trasToque: e.hadRecentInput, fase: window.__fase,
      fuentes: e.sources.map((s) => { const el = s.node && (s.node.nodeType === 1 ? s.node : s.node.parentElement);
        return { nodo: nombre(s.node), tocable: !!(el && el.closest("a, button, input, select, textarea, summary, label, [role=button], [role=tab]")), de: r(s.previousRect), a: r(s.currentRect) }; }) });
    e.sources.forEach((s) => marcar(s.currentRect)); } }).observe({ type: "layout-shift", buffered: true });
})()`;

/** CLS como lo calcula Chrome: la mayor ventana de saltos sin toque reciente (menos de 1 s entre ellos, 5 s como mucho). */
export function cls(saltos: Pick<Salto, "t" | "valor" | "trasToque">[]): number {
  let mejor = 0, suma = 0, inicio = -Infinity, previo = -Infinity;
  for (const s of saltos.filter((x) => !x.trasToque).sort((a, b) => a.t - b.t)) {
    if (s.t - previo >= 1000 || s.t - inicio >= 5000) { suma = 0; inicio = s.t; }
    suma += s.valor; previo = s.t; mejor = Math.max(mejor, suma);
  }
  return mejor;
}

/** Lo que la persona abre sin cambiar nada: el menú o el panel, el chat y los desplegables. */
async function flujo(p: Page, telefono: boolean) {
  const tocar = async (sel: string, max = 1) => {
    const todos = p.locator(sel);
    const n = Math.min(await todos.count(), max);
    for (let i = 0; i < n; i++) {
      const el = todos.nth(i);
      if (!(await el.isVisible().catch(() => false))) continue;
      await el.click({ timeout: 2000 }).catch(() => undefined);
      await p.waitForTimeout(900);
    }
  };
  await tocar(telefono ? ".panel-menu" : ".panel-plegar");
  await tocar(telefono ? ".panel-menu" : ".panel-plegar");
  await tocar("main summary", 4);
  await tocar("button.flotante-izq");
  await tocar("button.flotante-izq");
}

async function medir(nav: Awaited<ReturnType<typeof chromium.launch>>, ruta: string, telefono: boolean, dir: string) {
  const nombre = `${ruta.replace(/\//g, "_").replace(/^_/, "") || "inicio"}-${telefono ? "telefono" : "escritorio"}`;
  const tmp = path.join(dir, ".video-" + nombre);
  const ctx = await nav.newContext({
    viewport: telefono ? { width: 390, height: 844 } : { width: 1440, height: 900 },
    isMobile: telefono, hasTouch: telefono, recordVideo: { dir: tmp, size: telefono ? { width: 390, height: 844 } : { width: 1440, height: 900 } },
  });
  const p = await ctx.newPage();
  await p.addInitScript(OBSERVADOR);
  const cdp = await ctx.newCDPSession(p);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  // «Slow 4G» de DevTools.
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 562.5, downloadThroughput: (1.6 * 1024 * 1024 / 8) * 0.9, uploadThroughput: (750 * 1024 / 8) * 0.9 });
  if (telefono) await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  let fallo = "";
  try {
    if (process.env.SALTOS_VISITAS === "2") {
      await p.goto(BASE + ruta, { waitUntil: "load", timeout: 120_000 });
      await p.waitForLoadState("networkidle", { timeout: 30_000 }).catch(() => undefined);
      await p.waitForTimeout(1500);
    }
    await p.goto(BASE + ruta, { waitUntil: "load", timeout: 120_000 });
    await p.waitForLoadState("networkidle", { timeout: 30_000 }).catch(() => undefined);
    await p.waitForTimeout(3000);
    await p.evaluate("window.__fase = 'flujo'");
    await flujo(p, telefono);
    await p.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => undefined);
    await p.waitForTimeout(2000);
  } catch (e) { fallo = e instanceof Error ? e.message.split("\n")[0] ?? "" : String(e); }
  const saltos = (await p.evaluate("window.__saltos").catch(() => [])) as Salto[];
  const video = p.video();
  await ctx.close();
  if (video) { await fs.promises.rename(await video.path(), path.join(dir, nombre + ".webm")).catch(() => undefined); }
  await fs.promises.rm(tmp, { recursive: true, force: true });
  return { ruta, ancho: telefono ? 390 : 1440, nombre, saltos, fallo };
}

async function main() {
  const [salida = "saltos", etiqueta = "antes", ...extra] = process.argv.slice(2);
  const dir = path.join(salida, etiqueta);
  fs.mkdirSync(dir, { recursive: true });
  const soloEstas = extra.filter((r) => r.startsWith("/"));
  const rutas = process.env.SALTOS_SOLO === "1" ? soloEstas : [...RUTAS, ...soloEstas];
  const nav = await chromium.launch({ executablePath: rutaChrome() });
  const filas: Awaited<ReturnType<typeof medir>>[] = [];
  for (const telefono of [true, false]) {
    for (const r of rutas) {
      const f = await medir(nav, r, telefono, dir);
      filas.push(f);
      const carga = f.saltos.filter((s) => s.fase === "carga");
      console.log(`${f.nombre}: CLS ${cls(carga).toFixed(3)} · ${carga.length} al cargar · ${f.saltos.length - carga.length} después${f.fallo ? " · FALLO " + f.fallo : ""}`);
    }
  }
  await nav.close();
  const rect = (q: Rect) => `${q.x},${q.y} ${q.width}×${q.height}`;
  const md = [`# Saltos de la página (${etiqueta})`, "", `Base: ${BASE} · conexión lenta, sin caché`, "",
    "| Pantalla | Ancho | CLS al cargar | Saltos al cargar | Movieron algo tocable | Después (sin toque) |", "| --- | --- | --- | --- | --- | --- |"];
  for (const f of filas) {
    const carga = f.saltos.filter((s) => s.fase === "carga");
    const despues = f.saltos.filter((s) => s.fase !== "carga" && !s.trasToque);
    md.push(`| ${f.ruta} | ${f.ancho} | ${cls(carga).toFixed(3)} | ${carga.length} | ${f.saltos.filter((s) => !s.trasToque && s.fuentes.some((x) => x.tocable)).length} | ${despues.length} |`);
  }
  for (const f of filas) {
    if (!f.saltos.length && !f.fallo) continue;
    md.push("", `## ${f.ruta} (${f.ancho})`, f.fallo ? `FALLO: ${f.fallo}` : "");
    for (const s of f.saltos) {
      md.push(`- ${s.t} ms · ${s.valor.toFixed(4)} · ${s.fase}${s.trasToque ? " · tras un toque" : ""}`);
      for (const x of s.fuentes) md.push(`  - \`${x.nodo}\`${x.tocable ? " (tocable)" : ""}: ${rect(x.de)} → ${rect(x.a)}`);
    }
  }
  fs.writeFileSync(path.join(dir, "informe.md"), md.join("\n") + "\n");
  fs.writeFileSync(path.join(dir, "informe.json"), JSON.stringify(filas, null, 1));
  console.log(path.join(dir, "informe.md"));
}
if (process.argv[1]?.endsWith("saltos.ts")) void main();
