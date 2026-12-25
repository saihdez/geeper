/** Fija lo que la copia de una web conserva pieza por pieza: adornos, animaciones, fotos por ancho, enlaces, menús y lo que se omite. */
import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { rutaChrome } from "@/lib/navegador";
import { copiarPropia } from "@/servicios/webs/propia";

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
const gif = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
const pagina = `<!doctype html><html style="scroll-behavior:smooth;scrollbar-gutter:stable;scrollbar-width:thin"><head><meta charset="utf-8"><style>
body{margin:0;font-family:sans-serif;background-image:url(/foto.png)}
header{position:fixed;top:0;width:100%;height:60px}
.punto::before{content:"•";color:red}@media(max-width:760px){.punto::before{content:none}.punto{color:blue}}
@keyframes gira{from{transform:rotate(0deg)}to{transform:rotate(90deg)}}
.gira{width:40px;height:40px;background:#0a0;animation:gira 3s linear infinite}
.fondo::after{content:"";position:absolute;left:0;right:0;top:0;height:4px;background:#00f}.fondo{position:relative;height:80px}
.renglones{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.mascara{width:20px;height:20px;background:#000;mask-image:linear-gradient(#000,#000)}
#cookie-aviso{position:fixed;bottom:0}.sub{text-decoration:underline dotted red}
</style></head><body><header><nav><a href="/#inicio">Ir al inicio</a></nav><button type="button" aria-controls="menu" aria-expanded="false">Menú</button></header>
<main style="padding-top:80px"><h1 id="inicio">Título &amp; más</h1><p class="punto">Uno</p><div class="gira"></div><div class="fondo">Fondo</div>
<p class="renglones">Texto largo</p><a class="sub" href="https://ejemplo.com/a?b=1&c=2">Fuera</a><a href="javascript:void 0">Nada</a><br><hr>
<picture><source media="(max-width:760px)" srcset="/chica.gif"><img src="/foto.png" alt="Una foto" width="50" height="50"></picture>
<img src="/no-esta.png" alt="Perdida" width="0" height="0"><i class="mascara"></i>
<svg width="30" height="30" aria-label="Icono"><rect width="30" height="30" fill="red"/></svg>
<custom-pieza style="display:block">Pieza propia</custom-pieza><div style="display:none">Oculto</div>
<form><input value="x"></form><script>1</script><dialog open>Diálogo</dialog><div id="cookie-aviso">Usamos cookies</div></main></body></html>`;

describe.skipIf(!rutaChrome())("copia de una web", () => {
  let d: Awaited<ReturnType<typeof copiarPropia>>;
  let carpeta: string;
  let servidor: http.Server;
  beforeAll(async () => {
    vi.stubEnv("GEEPER_REPLICAR_LOCAL", "1");
    servidor = http.createServer((q, r) => {
      const cuerpo = { "/": [pagina, "text/html"], "/foto.png": [png, "image/png"], "/chica.gif": [gif, "image/gif"] }[q.url!];
      if (!cuerpo) return void r.writeHead(404).end();
      r.writeHead(200, { "content-type": cuerpo[1] as string }).end(cuerpo[0]);
    });
    await new Promise<void>((listo) => servidor.listen(0, "127.0.0.1", listo));
    carpeta = await fs.mkdtemp(path.join(os.tmpdir(), "geeper-propia-"));
    d = await copiarPropia(`http://127.0.0.1:${(servidor.address() as { port: number }).port}/`, carpeta);
    if (process.env.LOTE_VOLCADO) await fs.writeFile(process.env.LOTE_VOLCADO, JSON.stringify([d.html, d.css, (await fs.readdir(carpeta)).sort()], null, 1).replaceAll(/127\.0\.0\.1:\d+/g, "SITIO"));
  });
  afterAll(async () => {
    servidor.close();
    await fs.rm(carpeta, { recursive: true, force: true });
    vi.unstubAllEnvs();
  });

  it("conserva textos, enlaces y atributos, y omite scripts, formularios, diálogos y avisos de cookies", () => {
    expect(d.html).toContain('id="gw-inicio">Título &amp; más</h1>');
    expect(d.html).toContain('href="#gw-inicio">Ir al inicio</a>');
    expect(d.html).toContain('rel="noopener noreferrer" href="https://ejemplo.com/a?b=1&amp;c=2">Fuera</a>');
    expect(d.html).toMatch(/<a class="gw\d+">Nada<\/a>/);
    expect(d.html).toContain('aria-controls="gw-menu" aria-expanded="false">Menú</button>');
    expect(d.html).toMatch(/<div class="gw\d+">Pieza propia<\/div>/);
    expect(d.html).toMatch(/<br><hr>/);
    expect(d.html).toMatch(/alt="Perdida"/);
    expect(d.html).not.toMatch(/<input|<script|Diálogo|cookies|Oculto/);
  });

  it("usa la foto de cada ancho y vuelve imagen los iconos", async () => {
    expect(d.html).toMatch(/<picture class="gw\d+"><source media="\(max-width:760px\)" srcset="medios\/web-\w+\.gif"><img class="gw\d+" src="medios\/web-\w+\.png" alt="Una foto"><\/picture>/);
    expect(d.html).toMatch(/<img class="gw\d+" aria-label="Icono" src="medios\/web-\w+\.png" alt="">/);
    expect((await fs.readdir(carpeta)).some((n) => n.endsWith(".gif"))).toBe(true);
  });

  it("guarda adornos, animaciones, desplazamiento y lo que cambia en el teléfono", () => {
    expect(d.css).toMatch(/\.gw\d+::before\{content:"•"/);
    expect(d.css).toMatch(/\.gw\d+::after\{[^}]*width:100%/);
    expect(d.css).toMatch(/@keyframes gwAnim\d+x0\{0%\{[^}]*transform:rotate\(0deg\)/);
    expect(d.css).toMatch(/animation:gwAnim\d+x0 3000ms linear 0ms infinite normal none/);
    expect(d.css).toContain("html{scroll-behavior:smooth}");
    expect(d.css).toContain("html{scrollbar-gutter:stable;scrollbar-width:thin}");
    expect(d.css).toMatch(/background-image:url\("medios\/web-\w+\.png"\)/);
    expect(d.css).toContain("text-decoration-style:dotted");
    expect(d.css).toContain("display:-webkit-box");
    const telefono = d.css.slice(d.css.indexOf("@media(max-width:760px){"));
    expect(telefono).toMatch(/\.gw\d+::before\{content:none\}/);
    expect(telefono).toContain("color:rgb(0, 0, 255)");
  });
});
