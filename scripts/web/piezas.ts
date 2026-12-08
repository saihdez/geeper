/** Las piezas de Geeper en la web que arma scripts/web/armar.ts (funciones puras, con pruebas). */

/**
 * Prefijos de las páginas con parte variable, sacados de los archivos exportados («/proyectos/_/index.html»
 * → «/proyectos/»). Los más largos primero: «/juegos/consola/» antes que «/juegos/».
 */
export function dinamicasDe(archivos: string[]): string[] {
  const prefijos = new Set<string>();
  for (const a of archivos) {
    const i = a.indexOf("/_/");
    if (i >= 0) prefijos.add(a.slice(0, i + 1));
  }
  return [...prefijos].sort((x, y) => y.length - x.length || x.localeCompare(y));
}

export function armarServiceWorker(plantilla: string, o: { base: string; version: string; archivos: string[]; dinamicas: string[] }): string {
  const marcas = ["__BASE__", "__VERSION__", "__ARCHIVOS__", "__DINAMICAS__"];
  for (const m of marcas) if (!plantilla.includes(m)) throw new Error(`web/sw.js no tiene ${m}`);
  return plantilla
    .replace('"__BASE__"', JSON.stringify(o.base))
    .replace('"__VERSION__"', JSON.stringify(o.version))
    .replace("__ARCHIVOS__", JSON.stringify(o.archivos))
    .replace("__DINAMICAS__", JSON.stringify(o.dinamicas));
}

export function manifiesto(base: string) {
  return {
    name: "Geeper",
    short_name: "Geeper",
    description: "Estudio de video que usa la potencia de tu PC",
    lang: "es",
    start_url: `${base}/`,
    scope: `${base}/`,
    display: "standalone",
    background_color: "#0b0d12",
    theme_color: "#0b0d12",
    icons: [
      { src: `${base}/icono.png`, sizes: "1024x1024", type: "image/png", purpose: "any" },
      { src: `${base}/icono.svg`, sizes: "any", type: "image/svg+xml" },
    ],
  };
}

/**
 * Vercel (y GitHub Pages) responden 404.html a una dirección que no existe como archivo (/proyectos/abc/ la primera
 * vez, antes de que esté el service worker): se va a la portada con la dirección en «?ir=», y la web la abre
 * cuando el service worker ya está a cargo (motor-web.tsx).
 */
export function pagina404(base: string): string {
  const b = JSON.stringify(base);
  return `<!doctype html><html lang="es"><meta charset="utf-8"><title>Geeper</title><meta name="viewport" content="width=device-width,initial-scale=1">
<body style="background:#0b0d12;color:#e5e7eb;font-family:system-ui,sans-serif;padding:3rem">Abriendo Geeper…
<script>(function(){var b=${b},p=location.pathname;if(p.indexOf(b+"/")===0&&p!==b+"/"){location.replace(b+"/?ir="+encodeURIComponent(p+location.search));}else{document.body.textContent="Esta dirección no existe en Geeper.";}})();</script></body></html>
`;
}
