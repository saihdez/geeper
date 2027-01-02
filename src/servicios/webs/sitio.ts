import fs from "node:fs/promises";
import path from "node:path";
import { rutaChrome } from "@/lib/navegador";
import { esc } from "@/lib/invitaciones/compilar";
import type { Diseno } from "@/lib/webs/diseno";
import { copiarPropia, type SesionSitio } from "./propia";

const internos = / href="(https?:\/\/[^"]+)"/gi;
const desescapar = (v: string) => v.replaceAll("&amp;", "&").replaceAll("&#39;", "'");
export const paginaValida = /^(index|pagina-[1-9]\d{0,3})\.html$/;

function destino(url: URL, base: URL) {
  if (url.host.replace(/^www\./, "") !== base.host.replace(/^www\./, "")) return;
  url.hash = "";
  url.host = base.host;
  url.protocol = base.protocol;
  for (const k of Array.from(url.searchParams.keys())) if (/^(utm_|fbclid|gclid)/i.test(k)) url.searchParams.delete(k);
  return url.href;
}

export function conectar(html: string, base: URL, paginas: Map<string,string>) {
  return html.replace(internos, (todo, valor: string) => {
    if (!URL.canParse(desescapar(valor))) return "";
    const u = new URL(desescapar(valor));
    const ancla = u.hash;
    const clave = destino(u,base);
    const subdominio = u.hostname.endsWith("." + base.hostname.replace(/^www\./, ""));
    if (!clave && !subdominio) return todo;
    const local = clave && paginas.get(clave);
    return local ? ` href="${local}${ancla ? "#gw-" + esc(ancla.slice(1)) : ""}"` : ' aria-disabled="true" title="Página no disponible en esta copia"';
  });
}

export interface ProgresoSitio { leidas: number; encontradas: number; omitidas: number }

export async function copiarSitio(url: string, dir: string, progreso?: (p: ProgresoSitio) => void) {
  const { chromium } = await import("playwright-core");
  const navegador = await chromium.launch({executablePath:rutaChrome()});
  const sesion: SesionSitio = { navegador, portada: true, cache: new Map(), menus: new Map() };
  const base = new URL(url);
  const carpeta = path.join(dir,"paginas");
  const medios = path.join(dir,"medios");
  const cola = [destino(new URL(url),base)!];
  const conocidas = new Set(cola);
  const paginas = new Map<string,string>();
  const omitidas = new Set<string>();
  let bytes = 0;
  function descubrir(html: string) {
    for (const m of html.matchAll(internos)) {
      if (!URL.canParse(desescapar(m[1]!))) continue;
      const u = new URL(desescapar(m[1]!));
      const clave = destino(u,base);
      if (!clave || conocidas.has(clave)) continue;
      conocidas.add(clave);
      if (u.username || u.password || /\.(?:pdf|mp[34]|zip|png|jpe?g|svg|webp|csv|xml|json|exe|dmg|glb|gltf)$/i.test(u.pathname) ||
          /\/(?:api|admin|login|entrar|registro|signup|logout|salir|auth|checkout|cuenta|account|reset|prueba)(?:\/|$)/i.test(u.pathname) ||
          /(?:token|session|password|secret|signature|code)=/i.test(u.search) || cola.length >= 250) {
        omitidas.add(clave);
      } else cola.push(clave);
    }
  }
  try {
    await fs.mkdir(carpeta,{recursive:true});
    const ruta = (n: string) => path.join(carpeta,n + ".json");
    const portada = await copiarPropia(cola[0]!,medios,sesion);
    sesion.portada = false;
    paginas.set(cola[0]!, "index.html");
    descubrir(portada.html);
    for (const menu of sesion.menus.values()) descubrir(menu);
    const informar = () => progreso?.({leidas:paginas.size,encontradas:conocidas.size,omitidas:omitidas.size});
    informar();
    // Un fondo WebGL puede ocupar toda la memoria gráfica de una pestaña.
    const simultaneas = portada.html.includes("data-gw-fondo") ? 1 : 3;
    for (let i=1; i<cola.length;) {
      const lote = cola.slice(i,i+simultaneas);
      await Promise.all(lote.map(async (actual,k) => {
        if (bytes > 240_000_000) { omitidas.add(actual); return; }
        try {
          const pagina = await copiarPropia(actual,medios,sesion);
          const nombre = "pagina-" + (i+k) + ".html";
          const crudo = JSON.stringify(pagina);
          bytes += Buffer.byteLength(crudo);
          await fs.writeFile(ruta(nombre), crudo);
          paginas.set(actual,nombre);
          descubrir(pagina.html);
        } catch { omitidas.add(actual); }
      }));
      informar();
      i += lote.length;
    }
    function finalizar(d: Diseno) {
      const menu = Array.from(sesion.menus, ([id,links]) => d.html.includes('aria-controls="'+id+'"') && !d.html.includes(' id="'+id+'"') ?
        `<nav hidden class="gw-menu" id="${id}">${links}</nav>` : "").join("");
      const principal = d.html.match(/<header\b[\s\S]*?<\/header>/)?.[0];
      if (principal && principal.includes("<button")) {
        const enlaces = new Map<string,string>();
        for (const m of (principal + menu).matchAll(/<a [^>]*href="(https?:[^"]+)"[^>]*>([\s\S]*?)<\/a>/g)) {
          const texto = m[2]!.replace(/<[^>]*>/g,"").trim();
          if (texto) enlaces.set(m[1]!,texto);
        }
        if (enlaces.size) {
          d.html = d.html.replace(/<button([^>]*?)>((?:<span[^>]*>|<\/span>|\s)*Men[uú])<\/button>/i, (todo, attrs, texto) =>
            attrs.includes("aria-controls") ? todo : `<button${attrs} aria-controls="gw-portatil" aria-expanded="false">${texto}</button>`);
          if (d.html.includes('aria-controls="gw-portatil"')) d.html += '<nav hidden id="gw-portatil" class="gw-menu">' + Array.from(enlaces,([href,t])=>`<a href="${href}">${t}</a>`).join("") + '</nav>';
        }
      }
      d.html = conectar(d.html + menu,base,paginas);
      d.css += "\n.gw-menu{position:fixed;z-index:99999;inset:76px max(4vw,calc(50% - 540px)) auto;background:Canvas;color:CanvasText;padding:24px;max-height:72vh;overflow:auto;border-radius:16px;box-shadow:0 12px 40px #0002}.gw-menu[data-gw-abierto]{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,215px),1fr));gap:8px}.gw-menu a{color:inherit;padding:9px;text-decoration:none}.gw-menu a:hover{background:#8896a522}";
      return d;
    }
    for (const nombre of paginas.values()) if (nombre !== "index.html") {
      const d = JSON.parse(await fs.readFile(ruta(nombre),"utf8"));
      await fs.writeFile(ruta(nombre), JSON.stringify(finalizar(d)));
    }
    await fs.writeFile(path.join(carpeta,"rutas.json"), JSON.stringify(Object.fromEntries(paginas)));
    await fs.writeFile(path.join(carpeta,"resumen.json"), JSON.stringify({leidas:paginas.size, encontradas:conocidas.size, omitidas:omitidas.size}));
    return finalizar(portada);
  } finally { await navegador.close(); }
}
