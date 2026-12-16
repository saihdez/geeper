/**
 * Busca lo que se rompe con datos extremos (scripts/ui/datos-extremos.ts): recorre las pantallas a 320, 390 y
 * 1440 px, guarda una captura de cada una y apunta lo que se sale de la página o de su caja, las imágenes que no
 * cargan, las barras de avance fuera de rango y los textos delatores («NaN», «undefined», «1 videos», «1970»…).
 *
 *   GEEPER_URL=http://127.0.0.1:3310 pnpm tsx scripts/ui/romper.ts <carpeta> [ruta…]
 */
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { rutaChrome } from "../../src/lib/navegador";

const BASE = process.env.GEEPER_URL ?? "http://127.0.0.1:3310";
const RUTAS = ["/", "/trabajos", "/cuentas", "/resultados", "/clips", "/plantillas", "/anuncios", "/negocios", "/sistema", "/media", "/juegos", "/webs", "/invitaciones", "/avatares", "/escenas-3d", "/workflows", "/programas", "/nuevo"];

// Corre dentro de la página. Va como texto para que el compilador no le meta ayudas que allí no existen.
const REVISAR = `(() => {
  const W = document.documentElement.clientWidth, fallos = [];
  const quien = (e) => { const p = []; let x = e; for (let i = 0; i < 3 && x && x !== document.body; i++, x = x.parentElement)
    p.unshift(x.tagName.toLowerCase() + (typeof x.className === "string" && x.className ? "." + x.className.trim().split(/\\s+/).slice(0, 3).join(".") : "")); return p.join(" > "); };
  const corto = (t) => (t || "").replace(/\\s+/g, " ").trim().slice(0, 60);
  if (document.documentElement.scrollWidth > W + 1) fallos.push("PÁGINA se sale " + (document.documentElement.scrollWidth - W) + " px");
  for (const el of document.querySelectorAll("body *")) {
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const cs = getComputedStyle(el); if (cs.visibility === "hidden" || cs.position === "fixed") continue;
    const padre = el.parentElement && el.parentElement.getBoundingClientRect();
    if (r.right > W + 1 && !(padre && padre.right > W + 1)) {
      // Dentro de una zona con desplazamiento propio no cuenta: es lo esperado.
      let x = el.parentElement, rueda = false; for (; x && x !== document.body; x = x.parentElement) { const o = getComputedStyle(x).overflowX; if (o === "auto" || o === "scroll" || o === "hidden") { rueda = true; break; } }
      if (!rueda) fallos.push("SE SALE de la página: " + quien(el) + " «" + corto(el.textContent) + "»");
    }
    const propio = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (propio && el.scrollWidth > el.clientWidth + 1 && cs.overflowX === "visible" && cs.display !== "inline")
      fallos.push("TEXTO se sale de su caja (" + (el.scrollWidth - el.clientWidth) + " px): " + quien(el) + " «" + corto(el.textContent) + "»");
    if (propio && cs.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1 && !el.title && !el.closest("[title]"))
      fallos.push("CORTADO sin forma de leerlo: " + quien(el) + " «" + corto(el.textContent) + "»");
    if (el.tagName === "IMG" && el.complete && el.naturalWidth === 0) fallos.push("IMAGEN rota: " + quien(el));
    if ((el.tagName === "IMG" || el.tagName === "svg") && cs.flexShrink !== "0" && el.parentElement && getComputedStyle(el.parentElement).display.includes("flex")) {
      const w = parseFloat(cs.width), dw = el.tagName === "IMG" ? el.width : parseFloat(el.getAttribute("width") || "0");
      if (dw && w < dw - 1) fallos.push("APLASTADO (" + Math.round(w) + " de " + dw + " px): " + quien(el));
    }
    if (el.getAttribute("role") === "progressbar") { const v = Number(el.getAttribute("aria-valuenow")); if (!(v >= 0 && v <= 100)) fallos.push("AVANCE fuera de rango (" + el.getAttribute("aria-valuenow") + "): " + quien(el)); }
  }
  const texto = document.body.innerText;
  const delatores = [/\\b(NaN|undefined|Infinity|Invalid Date)\\b/g, /\\[object Object\\]/g, /(^|[^\\d.,])1 (videos|tareas|cuentas|vistas|escenas|días|horas|minutos|segundos|meses|años|comentarios|publicaciones|intentos|versiones|clips|veces|resultados)\\b/g,
    /\\b(1970|1969)\\b/g, /&amp;|&lt;/g, /-\\d+ ?%/g, /\\b(1[1-9]\\d|[2-9]\\d\\d) ?%/g, /\\bnull\\b/g, /hace -\\d|en -\\d/g, /\\b\\d{5,}\\b/g, /TypeError|at \\/home\\//g];
  for (const re of delatores) for (const m of texto.matchAll(re)) { const i = m.index || 0; fallos.push("DELATOR «" + m[0].trim() + "»: …" + corto(texto.slice(Math.max(0, i - 30), i + 40)) + "…"); }
  return [...new Set(fallos)];
})()`;

async function main() {
  const [salida = "romper", ...extra] = process.argv.slice(2);
  fs.mkdirSync(salida, { recursive: true });
  const rutas = process.env.ROMPER_SOLO === "1" ? extra : [...RUTAS, ...extra];
  const nav = await chromium.launch({ executablePath: rutaChrome() });
  const lineas: string[] = [];
  for (const ancho of [320, 390, 1440]) {
    const ctx = await nav.newContext({ viewport: { width: ancho, height: 900 }, hasTouch: ancho < 700, isMobile: ancho < 700 });
    const p = await ctx.newPage();
    p.on("pageerror", (e) => lineas.push(`${ancho} ${p.url()}: ERROR DE LA PÁGINA ${e.message.split("\n")[0]}`));
    for (const r of rutas) {
      const resp = await p.goto(BASE + r, { waitUntil: "domcontentloaded", timeout: 120_000 }).catch(() => null);
      await p.waitForLoadState("networkidle", { timeout: 15_000 }).catch(() => undefined);
      await p.waitForTimeout(1200);
      if (!resp || resp.status() >= 400) lineas.push(`${ancho} ${r}: RESPUESTA ${resp?.status() ?? "sin respuesta"}`);
      const fallos = (await p.evaluate(REVISAR).catch((e) => ["no se pudo revisar: " + String(e).slice(0, 80)])) as string[];
      await p.screenshot({ path: path.join(salida, `${ancho}${r.replace(/\//g, "_") || "_inicio"}.png`), fullPage: true }).catch(() => undefined);
      for (const f of fallos.slice(0, 40)) lineas.push(`${ancho} ${r}: ${f}`);
      console.log(`${ancho} ${r}: ${fallos.length}`);
    }
    await ctx.close();
  }
  await nav.close();
  fs.writeFileSync(path.join(salida, "hallazgos.txt"), lineas.join("\n") + "\n");
  console.log(path.join(salida, "hallazgos.txt"));
}
if (process.argv[1]?.endsWith("romper.ts")) void main();
