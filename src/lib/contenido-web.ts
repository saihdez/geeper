/**
 * Lee lo que dice y muestra la página de una marca: sus secciones en orden y una foto de cada pantalla o
 * dibujo, sin fondo, para armar con eso su web nueva (webs/contenido.ts). Sólo páginas de la propia
 * persona (las de «Mi negocio»). Sólo servidor.
 */
import path from "node:path";
import { FFMPEG } from "./rutas";
import { abrirPagina } from "./marca-web";
import { correr } from "./proceso";
import { Bloque } from "./webs/contenido";

const MAX_IMAGENES = 14;
const MARGEN = 16;

/**
 * Corre dentro de la página. Con `#algo` en la dirección lee sólo esa parte (un producto dentro de la página
 * de su empresa). Cada pieza por fotografiar queda marcada con `data-geeper="n"`.
 */
const LEER = `(() => {
  const est = (e) => getComputedStyle(e);
  const limpio = (t) => (t || '').replace(/[↗→←↑↓]/g, ' ').replace(/\\s+/g, ' ').trim();
  // Lo que se lee, con un espacio donde se ve un espacio: dos palabras en etiquetas vecinas no quedan pegadas.
  const crudo = (e, sin) => {
    const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), r = document.createRange();
    let t = '', previa = null;
    for (let x = w.nextNode(); x; x = w.nextNode()) {
      if (!x.data.trim()) { t += ' '; continue; }
      const p = x.parentElement;
      if (!p || p.closest('script, style, .sr-only') || (sin && sin.contains(x))) continue;
      r.selectNodeContents(x);
      const c = r.getBoundingClientRect();
      if (c.width < 1) continue;
      if (previa && (c.left > previa.right + 1.5 || c.top >= previa.bottom - 2 || c.right < previa.left)) t += ' ';
      t += x.data; previa = c;
    }
    return limpio(t).replace(/ ([.,;:!?»)])/g, '$1');
  };
  const texto = (e, sin) => crudo(e, sin).replace(/^\\d{1,2}[.)]?\\s*(?=[A-ZÁÉÍÓÚÑ¿¡])/, '');
  // Un párrafo sin su enlace del final («Ver más →»); vacío si es casi todo enlace.
  const parrafo = (p) => {
    const enlaces = Array.from(p.querySelectorAll('a, button')), e = enlaces.at(-1), todo = texto(p);
    if (enlaces.reduce((n, x) => n + crudo(x).length, 0) > todo.length * 0.5) return '';
    if (!e || !todo.endsWith(crudo(e))) return todo;
    const resto = texto(p, e);
    return resto.length > todo.length * 0.55 && !resto.endsWith('?') ? resto : '';
  };
  const caja = (e) => e.getBoundingClientRect();
  const hay = (e) => { const r = caja(e); return r.width > 2 && r.height > 2; };
  const seVe = (e) => hay(e) && (!e.checkVisibility || e.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
  // La bajada y, si sigue la idea, la frase siguiente: un rótulo suelto (sin punto final) no se le pega.
  const unir = (l) => l.filter((t, i) => i === 0 || (i === 1 && /[.!?»]$/.test(l[0]) && /[.!?»]$/.test(t))).join(' ');
  const fijo = (e) => { for (; e && e !== document.body; e = e.parentElement) if (est(e).position === 'fixed') return true; return false; };
  const lleno = (c) => c && c !== 'transparent' && !/, 0\\)$/.test(c);
  const fondoDe = (e) => { for (; e; e = e.parentElement) if (lleno(est(e).backgroundColor)) return est(e).backgroundColor; return 'rgb(255, 255, 255)'; };
  const todos = (de, sel) => Array.from(de.querySelectorAll(sel)).filter(hay);
  let n = 0;
  const marcar = (e) => { if (!e.dataset.geeper) e.dataset.geeper = String(n++); return Number(e.dataset.geeper); };

  const visual = (zona, titulos) => {
    const libre = (e) => !titulos.some((t) => e.contains(t)) && !Array.from(e.querySelectorAll('p')).some((p) => p.closest('figure') === null && texto(p).length > 90);
    const fotos = todos(zona, 'img, video, svg').filter((e) => { const r = caja(e); return seVe(e) && r.width >= 140 && r.height >= 120 && r.width < innerWidth * 0.98; });
    if (fotos.length) {
      let junta = fotos[0];
      while (!fotos.every((f) => junta.contains(f))) junta = junta.parentElement;
      if (junta !== zona && libre(junta) && caja(junta).height <= 1000) return junta;
      return fotos.sort((a, b) => caja(b).width * caja(b).height - caja(a).width * caja(a).height)[0];
    }
    const cuadros = todos(zona, 'figure, div, ol, ul').filter((e) => {
      const r = caja(e), s = est(e);
      return seVe(e) && r.width >= 240 && r.height >= 200 && r.height <= 1000 && r.width <= innerWidth * 0.8 && libre(e) && (e.tagName === 'FIGURE' || lleno(s.backgroundColor) || s.backgroundImage !== 'none') && (e.tagName === 'FIGURE' || parseFloat(s.borderTopLeftRadius) >= 6);
    });
    return cuadros.sort((a, b) => caja(b).width * caja(b).height - caja(a).width * caja(a).height)[0] || null;
  };

  const listas = (partes, fuera) => partes.flatMap((p) => (/^(UL|OL)$/.test(p.tagName) ? [p] : Array.from(p.querySelectorAll('ul, ol'))))
    .filter((l) => !(fuera && fuera.contains(l)) && !l.querySelector('h1, h2, h3, h4, ul, ol'))
    .map((l) => Array.from(l.children).map((x) => texto(x)).filter((t) => t.length > 1))
    .filter((l) => l.length && l.every((t) => t.length <= 160)).flat();
  const parrafos = (partes, fuera) => partes.flatMap((p) => (/^(P|DD)$/.test(p.tagName) ? [p] : Array.from(p.querySelectorAll('p, dd'))))
    .filter((p) => hay(p) && !(fuera && fuera.contains(p)) && !p.closest('figure, button, li li, li:not(:has(h1, h2, h3, h4, dt)), summary') && texto(p).length > 1);
  const PRECIO = /^(₡|\\$|€|£|CRC|USD|MXN)\\s?\\d[\\d.,]*(\\s*(\\/|al|por)?\\s*(mes|año|month|year))?$/i;
  const precio = (partes) => partes.flatMap((p) => [p, ...p.querySelectorAll('*')]).filter((e) => e.children.length < 6).map((e) => crudo(e)).filter((t) => t.length < 40 && PRECIO.test(t)).sort((a, b) => b.length - a.length)[0] || '';
  const boton = (de) => todos(de, 'a, button').map((e) => [e, texto(e)]).filter(([e, t]) => t.length >= 3 && t.length <= 30 && lleno(est(e).backgroundColor) && caja(e).height >= 28).map(([, t]) => t)[0] || '';

  const leer = (el, suelto) => {
    const cab = todos(el, suelto ? 'h1, h2, h3, h4' : 'h1, h2')[0];
    if (!cab) return null;
    let titulos = [];
    if (!suelto) for (const sel of ['h3', 'h4', 'dt', 'summary']) { titulos = todos(el, sel).filter((h) => h !== cab && !h.closest('nav')); if (titulos.length) break; }
    const zonaDe = (h) => { let c = h; while (c.parentElement && c.parentElement !== el && !c.parentElement.contains(cab) && titulos.filter((t) => c.parentElement.contains(t)).length === 1) c = c.parentElement; return c; };
    const items = titulos.slice(0, 14).map((h) => {
      const c = zonaDe(h);
      const partes = c === h ? [] : [c];
      if (c === h) for (let s = h.nextElementSibling; s && !titulos.some((t) => t === s || s.contains(t)); s = s.nextElementSibling) partes.push(s);
      const v = c !== h && hay(c) ? visual(c, [cab, ...titulos]) : null;
      const buena = v && caja(v).height >= 150 && caja(v).width >= 200 ? v : null;
      const ps = parrafos(partes, buena);
      const cuerpo = ps.filter((p) => (h.compareDocumentPosition(p) & 4)).map(parrafo).filter((t) => t.length >= 22);
      return {
        titulo: texto(h), texto: unir(cuerpo), precio: precio(partes), alto: Math.round(caja(c).height),
        sobre: ps.filter((p) => (p.compareDocumentPosition(h) & 4)).map((p) => texto(p)).filter((t) => t.length <= 70)[0] || '',
        puntos: listas(partes, buena), imagen: buena ? marcar(buena) : null,
      };
    });
    const portada = cab.tagName === 'H1' || !!suelto;
    const conFoto = items.some((i) => i.imagen !== null);
    let v = conFoto ? null : visual(el, [cab, ...titulos]);
    let telon = null;
    if (portada && !suelto) {
      const arriba = todos(document, 'figure, img, canvas, video').filter((e) => { const r = caja(e); return seVe(e) && r.top + scrollY < innerHeight * 0.6 && r.height >= 280 && !e.closest('header, nav, dialog'); });
      telon = arriba.filter((e) => caja(e).width >= innerWidth * 0.95)[0] || null;
      v = v || arriba.filter((e) => caja(e).width >= 260 && caja(e).width < innerWidth * 0.7)[0] || null;
    }
    const cuerpos = parrafos([el], v).map(parrafo).filter((t) => t.length >= 22 && t.length <= 420);
    const ps = parrafos([el], v).filter((p) => (cab.compareDocumentPosition(p) & 4) && !titulos.some((t) => (t.compareDocumentPosition(p) & 4) || zonaDe(t).contains(p)));
    const lista = titulos[0] && titulos[0].closest('ol');
    return {
      fondo: fondoDe(cab), tinta: est(cab).color, portada,
      sobretitulo: parrafos([el], v).filter((p) => (p.compareDocumentPosition(cab) & 4)).map((p) => texto(p)).filter((t) => t.length > 2 && t.length <= 70)[0] || '',
      titulo: texto(cab), texto: portada && !suelto ? cuerpos.sort((a, b) => b.length - a.length)[0] || '' : unir(ps.map(parrafo).filter((t) => t.length >= 22)), boton: boton(el), alto: Math.round(caja(el).height),
      ordenada: !!lista && el.contains(lista), dudas: !!titulos[0] && /^(DT|SUMMARY)$/.test(titulos[0].tagName),
      puntos: titulos.length ? [] : listas([el], v), imagen: v ? marcar(v) : null, telon: telon ? marcar(telon) : null, items,
    };
  };

  const ancla = decodeURIComponent(location.hash.slice(1));
  const destino = ancla && document.getElementById(ancla);
  if (destino) { const b = leer(/^(ARTICLE|SECTION|LI)$/.test(destino.tagName) ? destino : destino.closest('article, li, section') || destino, true); return b ? [b] : []; }
  const vale = (e) => caja(e).height >= 120 && !fijo(e) && !e.closest('footer, dialog, nav, [role="dialog"]');
  let zonas = todos(document, 'section').filter((e) => vale(e) && !e.parentElement.closest('section'));
  if (zonas.filter((z) => z.querySelector('h1, h2')).length < 3) {
    const grandes = todos(document, 'h1, h2').filter(vale0);
    zonas = grandes.map((h) => { let c = h; while (c.parentElement && c.parentElement !== document.body && grandes.filter((g) => c.parentElement.contains(g)).length === 1) c = c.parentElement; return c; }).filter(vale);
  }
  function vale0(h) { return !fijo(h) && !h.closest('footer, dialog, nav, [role="dialog"]'); }
  return zonas.map((z) => leer(z, false)).filter(Boolean);
})()`;

/** Deja en la página sólo la pieza `n`: lo demás, invisible, y sus fondos de atrás, transparentes. */
const AISLAR = (n: number) => `(() => {
  document.getElementById('geeper-aislar')?.remove();
  document.querySelectorAll('.geeper-detras').forEach((e) => e.classList.remove('geeper-detras'));
  const e = document.querySelector('[data-geeper="${n}"]');
  for (let p = e.parentElement; p; p = p.parentElement) p.classList.add('geeper-detras');
  const s = document.createElement('style');
  s.id = 'geeper-aislar';
  s.textContent = 'body *:not([data-geeper="${n}"]):not([data-geeper="${n}"] *){visibility:hidden!important}[data-geeper="${n}"]{visibility:visible!important}html,body,.geeper-detras{background:none transparent!important}body::before,body::after,.geeper-detras::before,.geeper-detras::after{visibility:hidden!important}';
  document.head.append(s);
  e.scrollIntoView({ block: 'center', behavior: 'instant' });
})()`;

export interface ContenidoWeb {
  bloques: Bloque[];
  /** Archivo (dentro de `destino`) de cada pieza que se pudo fotografiar. */
  imagenes: Record<number, string>;
}

/** Abre la página, la lee y deja las fotos en `destino` como WebP. */
export async function leerContenido(url: string, destino: string): Promise<ContenidoWeb> {
  return abrirPagina(url, { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2, letras: true }, async (page) => {
    // De arriba abajo una vez, para que aparezca lo que entra al bajar.
    await page.evaluate(`(async () => { for (let y = 0; y < Math.min(document.documentElement.scrollHeight, 24000); y += 600) { scrollTo({ top: y, behavior: 'instant' }); await new Promise((r) => setTimeout(r, 90)); } scrollTo({ top: 0, behavior: 'instant' }); })()`);
    await page.waitForTimeout(500);
    const crudo = await page.evaluate(LEER);
    const bloques = Bloque.array().parse(crudo);
    const pedidas = [...new Set(bloques.flatMap((b) => [b.imagen, b.telon, ...b.items.map((i) => i.imagen)]))].filter((x): x is number => x !== null);
    const imagenes: Record<number, string> = {};
    for (const n of pedidas.slice(0, MAX_IMAGENES)) {
      try {
        await page.evaluate(AISLAR(n));
        await page.waitForTimeout(450);
        const r = await page.locator(`[data-geeper="${n}"]`).boundingBox();
        if (!r) continue;
        const y = await page.evaluate("scrollY") as number;
        const x0 = Math.max(0, r.x - MARGEN), y0 = Math.max(0, r.y + y - MARGEN);
        const png = path.join(destino, `pagina-${n}.png`);
        await page.screenshot({ path: png, fullPage: true, omitBackground: true, animations: "disabled", clip: { x: x0, y: y0, width: Math.min(1280 - x0, r.width + MARGEN * 2), height: r.height + MARGEN * 2 } });
        const { codigo } = await correr(FFMPEG, ["-y", "-v", "error", "-i", png, "-frames:v", "1", "-vf", "scale='min(1400,iw)':-2", "-c:v", "libwebp", "-quality", "86", path.join(destino, `pagina-${n}.webp`)], { timeout: 60_000, permitirFallo: true });
        if (codigo === 0) imagenes[n] = `pagina-${n}.webp`;
      } catch {
        // Una pieza que no se deja fotografiar no detiene a las demás: esa sección sale sin imagen.
      }
    }
    return { bloques, imagenes };
  });
}
