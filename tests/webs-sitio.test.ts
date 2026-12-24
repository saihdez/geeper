import { it, expect, vi } from "vitest";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { pathToFileURL } from "node:url";
import { unzipSync, strFromU8 } from "fflate";
import { rutaChrome } from "@/lib/navegador";
import { conectar, copiarSitio } from "@/servicios/webs/sitio";
import { crearWeb, dirWeb, guardarDiseno, vistaPrevia, zipVigente } from "@/servicios/webs/disco";

it("localiza enlaces de la misma web y conserva los externos", () => {
  const u = new URL("https://www.example.org/");
  const enlaces = '<a href="https://example.org/a?utm_source=web#info">Info</a><a href="https://www.example.org/login">Entrar</a><a href="https://app.example.org/cuenta">Cuenta</a><a href="https://example.net/">Otros</a>';
  const r = conectar(enlaces,u,new Map([["https://www.example.org/a","pagina-2.html"]]));
  expect(r).toContain('href="pagina-2.html#gw-info"');
  expect(r).toContain('href="https://example.net/"');
  expect(r).not.toContain("example.org");
});

it.skipIf(!rutaChrome())("recorre páginas, descubre menús, evita ciclos y vuelve a la portada sin red", async () => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), "geeper-sitio-"));
  vi.stubEnv("GEEPER_DATA",tmp);
  vi.stubEnv("GEEPER_REPLICAR_LOCAL","1");
  const vistos: string[] = [];
  const servidor = http.createServer((req,res) => {
    vistos.push(req.url!);
    res.writeHead(200,{"content-type":"text/html; charset=utf-8"});
    if (req.url === "/") res.end(`<style>@media(min-width:1920px){h1{margin-left:91px}}</style><header><nav><button type="button" aria-expanded="false" aria-controls="panel" onclick="document.getElementById('panel').innerHTML='<a href=/producto>Producto</a>'">Explorar</button><div hidden id="panel"></div></nav></header><h1>Portada</h1><a href="/login">Entrar</a>`);
    else if (req.url === "/producto") res.end('<h1>Producto</h1><a href="/detalle#ficha">Ficha</a><a href="/detalle">Detalles</a>');
    else res.end('<h1 id="ficha">Ficha</h1><a href="/">Inicio</a>');
  });
  try {
    await new Promise<void>(r => servidor.listen(0,"127.0.0.1",r));
    const dir = servidor.address();
    if (!dir || typeof dir === "string") throw Error();
    const web = await crearWeb({negocio:{nombre:"Prueba",preset:"tecnologia",idioma:"es"},objetivo:"escriban"});
    const d = await copiarSitio("http://127.0.0.1:" + dir.port + "/",dirWeb(web.id));
    servidor.close();
    await guardarDiseno(web.id,d);
    expect(vistos).not.toContain("/login");
    expect(vistos.filter(x=>x==="/detalle")).toHaveLength(1);
    expect(await vistaPrevia(web.id)).toContain('href="?pagina=pagina-1.html"');
    expect(await vistaPrevia(web.id,undefined,"pagina-1.html")).toContain('href="?pagina=pagina-2.html#gw-ficha"');
    await expect(vistaPrevia(web.id,undefined,"../web.json")).rejects.toThrow();
    const zip = unzipSync(await zipVigente(web.id));
    expect(strFromU8(zip["pagina-2.html"]!)).toContain('href="index.html"');
    const {chromium} = await import("playwright-core");
    const browser = await chromium.launch({executablePath:rutaChrome()});
    try {
      const page = await browser.newPage({offline:true});
      page.setDefaultTimeout(3500);
      await page.goto(pathToFileURL(path.join(dirWeb(web.id),"sitio","index.html")).href);
      await page.setViewportSize({ width: 2400, height: 975 });
      expect(await page.locator("h1").evaluate(e => getComputedStyle(e).marginLeft)).toBe("91px");
      await page.setViewportSize({ width: 1440, height: 900 });
      expect(await page.locator("h1").evaluate(e => getComputedStyle(e).marginLeft)).not.toBe("91px");
      for (const nombre of ["Explorar","Producto","Ficha","Inicio"]) await page.getByText(nombre,{exact:true}).click();
      expect(await page.locator("h1").innerText()).toBe("Portada");
    } finally { await browser.close(); }
  } finally {
    servidor.close();
    vi.unstubAllEnvs();
    await fs.rm(tmp,{recursive:true,force:true});
  }
},45000);
