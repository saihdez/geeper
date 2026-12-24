import fs from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { unzipSync } from "fflate";
import { expect, it, vi } from "vitest";
import { ffmpeg } from "@/lib/media";
import { rutaChrome } from "@/lib/navegador";
import { copiarPropia } from "@/servicios/webs/propia";
import { abrirDiseno, crearWeb, dirWeb, guardarDiseno, listarMedios, vistaPrevia, zipVigente } from "@/servicios/webs/disco";

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
const modelo = {
  asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
  buffers: [{ uri: "vertices.bin", byteLength: 36 }], bufferViews: [{ buffer: 0, byteLength: 36 }],
  accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: "VEC3", min: [0,0,0], max: [1,1,0] }],
};

function trianguloGlb() {
  const texto = Buffer.from(JSON.stringify({ ...modelo, buffers: [{ byteLength: 36 }] }));
  const largo = Math.ceil(texto.length / 4) * 4;
  const b = Buffer.alloc(20 + largo + 8 + 36, 32);
  b.write("glTF");
  b.writeUInt32LE(2, 4);
  b.writeUInt32LE(b.length, 8);
  b.writeUInt32LE(largo, 12);
  b.write("JSON", 16);
  texto.copy(b, 20);
  b.writeUInt32LE(36, 20 + largo);
  b.write("BIN\0", 24 + largo);
  Buffer.from(new Float32Array([0,0,0,1,0,0,0,1,0]).buffer).copy(b, 28 + largo);
  return b;
}

it.skipIf(!rutaChrome())("importa fotos, fondos, secciones y un glTF con buffer externo y abre el ZIP sin conexión", async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "geeper-propia-"));
  vi.stubEnv("GEEPER_DATA", tmp);
  vi.stubEnv("GEEPER_REPLICAR_LOCAL", "1");
  const clip = path.join(tmp, "clip.mp4");
  const server = http.createServer((req,res) => {
    if (req.url === "/escena") {
      res.writeHead(200, { "content-type": "text/html" }).end(`
        <style>html{scrollbar-gutter:stable;scrollbar-width:thin}h1{text-wrap:balance;text-decoration:underline 1px #ff8a3d;text-underline-offset:6px}</style>
        <h1>Escena</h1><canvas width="100" height="60"></canvas><footer>Fin</footer>
        <script>fetch('/otro.glb');fetch('/modelo.gltf');fetch('/vertices.bin')</script>`);
      return;
    }
    if (req.url === "/clip.mp4") {
      res.writeHead(200, { "content-type": "video/mp4" });
      void fs.readFile(clip).then(b => res.end(b));
      return;
    }
    if (req.url === "/otro.glb") return res.writeHead(200, { "content-type": "model/gltf-binary" }).end(trianguloGlb());
    if (req.url === "/modelo.gltf") return res.writeHead(200, { "content-type": "model/gltf+json" }).end(JSON.stringify(modelo));
    if (req.url === "/vertices.bin") return res.writeHead(200, { "content-type": "application/octet-stream" }).end(Buffer.from(new Float32Array([0,0,0,1,0,0,0,1,0]).buffer));
    if (req.url?.startsWith("/img")) return res.writeHead(200, { "content-type": "image/png" }).end(png);
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(`<!doctype html>
      <style>section{background-image:url(/img?fondo);padding:30px}model-viewer{display:block;height:240px;width:100%}
      @keyframes pulsar{from{opacity:.4}to{opacity:1}}h1{animation:pulsar 2s infinite alternate}
      aside{display:grid;grid-template-areas:"copy meet" "actions meet";grid-template-columns:1fr 1fr}
      aside p{grid-area:copy}aside b{grid-area:meet}aside a{grid-area:actions}
      aside p::before{content:"✓";display:block;height:44px}
      @media(max-width:600px){section{padding:10px}aside{grid-template-areas:"copy" "meet" "actions";grid-template-columns:1fr}
        aside p::before{height:22px}aside b::after{content:"Móvil"}}</style>
      <aside><p>Descripción</p><b>Foto</b><a href="#fin">Contacto</a></aside>
      <section><h1>Mi taller</h1><a href="#fin">Ir al final</a><model-viewer src="/modelo.gltf"></model-viewer></section>
      <section id="fin"><img loading="lazy" src="/img?foto" alt="Vista" onclick="alert(1)"><p>Fin</p></section>
      <video controls muted loop preload="none" poster="/img?foto"><source src="/clip.mp4"></video>
      <script>fetch('/otro.glb');fetch('/vertices.bin')</script>`);
  });
  try {
    await ffmpeg(["-v","error","-f","lavfi","-i","testsrc2=size=160x90:duration=2","-an","-c:v","libx264",clip]);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    const dir = server.address();
    if (!dir || typeof dir === "string") throw Error();
    const w = await crearWeb({ negocio: { nombre: "Taller", preset: "generico", idioma: "es" }, objetivo: "escriban" });
    const d = await copiarPropia("http://127.0.0.1:" + dir.port + "/", path.join(dirWeb(w.id), "medios"));
    const escena = await copiarPropia("http://127.0.0.1:" + dir.port + "/escena", path.join(tmp, "escena"));
    expect(escena.html).toContain('data-gw-modelo="medios/');
    expect(escena.html).not.toContain("<model-viewer");
    expect(escena.css).toContain("scrollbar-width:thin");
    expect(escena.css).toContain("text-wrap-style:balance");
    expect(escena.css).toContain("text-decoration-color:rgb(255, 138, 61)");
    expect(escena.css).toContain("text-decoration-thickness:1px");
    expect(escena.css).toContain("text-underline-offset:6px");
    server.close();
    expect(d.html.match(/<section /g)).toHaveLength(2);
    expect(d.html).toContain('href="#gw-fin"');
    expect(d.html).not.toMatch(/onclick|<script|127\.0\.0\.1/);
    expect(d.css).toContain('url("medios/web-');
    expect(d.css).toContain("padding-top:10px");
    expect(d.html).toContain(".gltf");
    expect(d.html).toContain(".glb");
    expect(d.css).toContain("@keyframes gwAnim");
    expect(d.html).toMatch(/<video src="medios\/web-\w+\.mp4"/);
    await guardarDiseno(w.id, d);
    // Simula la pérdida de reglas anidadas al exportar desde el editor.
    await guardarDiseno(w.id, { ...d, css: d.css.split("@media(prefers-reduced-motion")[0] });
    expect((await abrirDiseno(w.id)).inicial).toContain("@keyframes gwAnim");
    expect(await listarMedios(w.id)).toEqual([expect.stringMatching(/\.png$/), expect.stringMatching(/\.png$/)]);
    expect((await abrirDiseno(w.id)).inicial).toContain("/api/webs/" + w.id + "/medios/web-");
    expect(await vistaPrevia(w.id)).toContain("data:model/gltf+json;base64,");
    const zip = unzipSync(await zipVigente(w.id));
    expect(Object.keys(zip).some(n => n.endsWith(".mp4"))).toBe(true);
    expect(Object.keys(zip).some(n => n.endsWith(".gltf"))).toBe(true);
    const { chromium } = await import("playwright-core");
    const nav = await chromium.launch({ executablePath: rutaChrome(), args: ["--enable-unsafe-swiftshader"] });
    try {
      const page = await nav.newPage({ offline: true, viewport: { width: 390, height: 800 } });
      await page.goto(pathToFileURL(path.join(dirWeb(w.id), "sitio/index.html")).href);
      expect(await page.locator("h1").evaluate(e => e.getAnimations().length)).toBe(1);
      expect(await page.locator("aside").evaluate(e => getComputedStyle(e).gridTemplateAreas)).toBe('"copy" "meet" "actions"');
      expect(await page.locator("aside p").evaluate(e => getComputedStyle(e,"::before").height)).toBe("22px");
      expect(await page.locator("aside b").evaluate(e => getComputedStyle(e,"::after").content)).toBe('"Móvil"');
      expect(await page.locator("aside").evaluate(e => e.children[2]!.getBoundingClientRect().top >= e.children[1]!.getBoundingClientRect().bottom)).toBe(true);
      const video = page.locator("video");
      await video.evaluate(e => (e as HTMLVideoElement).play());
      await expect.poll(() => video.evaluate(e => (e as HTMLVideoElement).currentTime)).toBeGreaterThan(0);
      expect(await page.locator("img").evaluate(e => (e as HTMLImageElement).naturalWidth)).toBe(1);
      expect(await page.locator("section").first().evaluate(e => getComputedStyle(e).paddingTop)).toBe("10px");
      expect(await page.locator("model-viewer").count()).toBe(2);
      for (const visor of await page.locator("model-viewer").all()) {
        await visor.scrollIntoViewIfNeeded();
        await expect.poll(() => visor.evaluate(e => (e as HTMLElement & { loaded: boolean }).loaded), { timeout: 10000 }).toBe(true);
      }
    } finally { await nav.close(); }
  } finally {
    server.close();
    vi.unstubAllEnvs();
    await fs.rm(tmp, { recursive: true, force: true });
  }
}, 40000);
