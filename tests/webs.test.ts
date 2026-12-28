import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { unzipSync, strFromU8 } from "fflate";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { rutaChrome } from "@/lib/navegador";
import { aplicar } from "@/lib/webs/acciones";
import { compilar, documento } from "@/lib/webs/compilar";
import { contactos } from "@/lib/webs/contacto";
import { zipVigente, borrarWeb, cambiarWeb, construirSitio, crearWeb, deshacerWeb, dirWeb, leerWeb, listarWebs, vistaPrevia } from "@/servicios/webs/disco";
import type { Web } from "@/lib/webs/esquema";
import { migrar } from "@/lib/webs/migrar";
import { pendientes } from "@/lib/webs/revisar";

const NEGOCIO = { nombre: "Panadería <La Espiga>", preset: "restaurante" as const, idioma: "es", ciudad: "Heredia", whatsapp: "8888 8888", descripcion: "Pan de masa madre." };

let tmp: string;
let antes: string | undefined;
beforeAll(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), "geeper-webs-"));
  antes = process.env.GEEPER_DATA;
  process.env.GEEPER_DATA = tmp;
});
afterAll(async () => {
  if (antes === undefined) delete process.env.GEEPER_DATA;
  else process.env.GEEPER_DATA = antes;
  await fs.rm(tmp, { recursive: true, force: true });
});

const nueva = () => crearWeb({ negocio: NEGOCIO, objetivo: "escriban" });

describe("webs", () => {
  it("descargar reconstruye el diseño vigente aunque el ZIP en disco se haya quedado atrás", async () => {
    const web = await nueva();
    await fs.writeFile(path.join(dirWeb(web.id), "sitio.zip"), "anterior");
    const archivos = unzipSync(await zipVigente(web.id));
    expect(strFromU8(archivos["index.html"]!)).toContain("La Espiga");
  });
  it("el movimiento elegido llega a la página publicada", async () => {
    const web = await nueva();
    const pagina = (movimiento: "ninguno" | "suave" | "profundo") => { const w = aplicar(web, { accion: "movimiento", movimiento }); return documento(w, compilar(w)); };
    expect(pagina("profundo")).toContain('"js","mueve","hondo"');
    expect(pagina("suave")).not.toContain('"hondo"');
    expect(pagina("ninguno")).not.toContain('"mueve"');
  });
  it("exporta datos estructurados válidos sin abrir etiquetas ni incluir contactos privados", async () => {
    const web = await nueva();
    web.negocio.nombre = "Café </script><script>1</script>";
    const html = documento(web, compilar(web));
    const marcado = html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)?.[1] ?? "";
    expect(JSON.parse(marcado)).toMatchObject({ "@type": "WebPage", name: web.negocio.nombre + " · Heredia", inLanguage: "es" });
    expect(marcado).not.toContain("<");
    expect(marcado).not.toContain("8888");
  });

  it("crea la web sin IA, con el estilo recomendado y un .zip que no depende de fuera", async () => {
    const web = await nueva();
    expect(web.estilo.tema).toBe("huerta");
    expect(web.secciones.map((s) => s.tipo)).toEqual(["menu", "portada", "beneficios", "preguntas", "llamado", "pie"]);
    expect((await listarWebs()).map((w) => w.id)).toContain(web.id);
    const zip = unzipSync(await fs.readFile(path.join(dirWeb(web.id), "sitio.zip")));
    const html = strFromU8(zip["index.html"]!);
    expect(Object.keys(zip)).toEqual(expect.arrayContaining(["index.html", "404.html", "estilos.css", "web.js"]));
    expect(html).toContain("Panadería &lt;La Espiga&gt;");
    expect(html).not.toContain("<La Espiga>");
    expect(html).toContain("https://wa.me/50688888888");
    const css = strFromU8(zip["estilos.css"]!);
    expect(css).not.toMatch(/https?:\/\//);
    for (const m of css.matchAll(/url\("([^"]+)"\)/g)) expect(zip[m[1]!], m[1]).toBeDefined();
  });

  it("no usa como enlace lo que no es una dirección", () => {
    expect(contactos({ ...NEGOCIO, whatsapp: undefined, enlace: "javascript:alert(1)" })).toEqual([]);
    expect(contactos({ ...NEGOCIO, whatsapp: "123", enlace: "mitienda.com" }).map((c) => c.href)).toEqual(["https://mitienda.com/"]);
  });

  it("cambia, ordena, quita y deshace", async () => {
    const web = await nueva();
    let w = await cambiarWeb(web.id, { accion: "variante", seccion: "portada" });
    expect(w.secciones[1]!.variante).toBe("lateral");
    w = await cambiarWeb(web.id, { accion: "mover", seccion: "preguntas", hacia: "arriba" });
    expect(w.secciones[2]!.tipo).toBe("preguntas");
    w = await cambiarWeb(web.id, { accion: "quitar", seccion: "preguntas" });
    expect(w.secciones.some((s) => s.tipo === "preguntas")).toBe(false);
    w = await deshacerWeb(web.id);
    expect(w.secciones[2]!.tipo).toBe("preguntas");
    expect((await leerWeb(web.id)).secciones[2]!.tipo).toBe("preguntas");
    await expect(cambiarWeb(web.id, { accion: "quitar", seccion: "menu" })).rejects.toThrow(/siempre/);
    await borrarWeb(web.id);
    await expect(leerWeb(web.id)).rejects.toThrow(/No encontramos/);
  });

  it("al borrarla, su carpeta queda en la papelera y las demás siguen", async () => {
    const [una, otra] = [await nueva(), await nueva()];
    await borrarWeb(una.id);
    const lista = (await listarWebs()).map((w) => w.id);
    expect(lista).not.toContain(una.id);
    expect(lista).toContain(otra.id);
    const guardada = (await fs.readdir(path.join(tmp, "papelera"))).find((n) => n.includes(una.id));
    expect(JSON.parse(await fs.readFile(path.join(tmp, "papelera", guardada!, "web.json"), "utf8")).id).toBe(una.id);
    await expect(borrarWeb(una.id)).rejects.toThrow(/No encontramos/);
  });

  it("«Conoce más» baja a la primera sección que sale, y las nuevas se pintan con sus puntos", async () => {
    let w = await nueva();
    w = aplicar(w, { accion: "textos", seccion: "beneficios", datos: { items: [] } });
    expect(compilar(w).cuerpo).toContain('href="#s-preguntas"');
    for (const tipo of ["pasos", "muestra", "detalle", "precios"] as const) {
      w = aplicar(w, { accion: "agregar", tipo });
      w = aplicar(w, { accion: "textos", seccion: tipo, datos: { items: [{ titulo: "Plan <uno>", texto: "", etiqueta: "₡3.500", puntos: ["Con <b>todo</b>"] }] } });
      const html = compilar(w).cuerpo;
      expect(html).toContain(`id="s-${tipo}"`);
      expect(html).not.toContain("<uno>");
      expect(html).not.toContain("<b>todo");
    }
  });

  it("una sección sin puntos no sale y se avisa", async () => {
    let w = await nueva();
    w = aplicar(w, { accion: "textos", seccion: "beneficios", datos: { items: [] } });
    expect(compilar(w).cuerpo).not.toContain("s-beneficios");
    expect(pendientes(w).map((p) => p.seccion)).toContain("beneficios");
  });

  it("no abre una web de un Geeper más nuevo", async () => {
    const w = await nueva();
    expect(() => migrar({ ...w, version: 99 })).toThrow(/más nuevo/);
  });

  it("copia el logo sólo si está en la carpeta de datos", async () => {
    await fs.mkdir(path.join(tmp, "marcas-web"), { recursive: true });
    await fs.writeFile(path.join(tmp, "marcas-web", "l.svg"), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    expect((await crearWeb({ negocio: NEGOCIO, objetivo: "vender", logo: "marcas-web/l.svg" })).negocio.logo).toBe("logo.svg");
    expect((await crearWeb({ negocio: NEGOCIO, objetivo: "vender", logo: "../../etc/hostname" })).negocio.logo).toBeUndefined();
  });

  it("la vista previa va en una sola página", async () => {
    const html = await vistaPrevia((await nueva()).id, "nocturno");
    expect(html).toContain("data:font/woff2;base64,");
    expect(html).not.toContain('href="estilos.css"');
    expect(documento(await nueva(), compilar(await nueva()))).toContain('href="estilos.css"');
  });
});

const chrome = rutaChrome();

describe.skipIf(!chrome)("la web compilada en el navegador", () => {
  it("no da errores ni se desborda a 390 y 1440 px, con menú a pantalla completa y objeto que gira", async () => {
    let web: Web = await nueva();
    const medios = path.join(dirWeb(web.id), "medios");
    await fs.mkdir(medios, { recursive: true });
    const imagenes = Array.from({ length: 8 }, (_, i) => `giro-${i}.svg`);
    for (const [i, n] of imagenes.entries()) {
      await fs.writeFile(path.join(medios, n), `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400"><rect x="100" y="100" width="200" height="200" fill="#9a3b1b" transform="rotate(${i * 11} 200 200)"/></svg>`);
    }
    web = {
      ...web,
      negocio: { ...web.negocio, nombre: "Panadería y repostería artesanal Supercalifragilisticoespialidoso" },
      secciones: [
        { ...web.secciones[0]!, variante: "pantalla" },
        web.secciones[1]!,
        { id: "objeto", tipo: "objeto", variante: "giro", datos: { titulo: "Nuestro pan", imagenes } },
        ...web.secciones.slice(2),
      ],
    };
    await construirSitio(web);

    const { chromium } = await import("playwright-core");
    const nav = await chromium.launch({ executablePath: chrome });
    try {
      for (const width of [390, 1440]) {
        const pagina = await nav.newPage({ viewport: { width, height: 844 } });
        const errores: string[] = [];
        pagina.on("pageerror", (e) => errores.push(e.message));
        pagina.on("console", (m) => m.type() === "error" && errores.push(m.text()));
        pagina.on("requestfailed", (r) => errores.push(r.url()));
        await pagina.goto(pathToFileURL(path.join(dirWeb(web.id), "sitio", "index.html")).href, { waitUntil: "networkidle" });
        expect(await pagina.evaluate(() => document.documentElement.scrollWidth - innerWidth), `ancho ${width}`).toBeLessThanOrEqual(0);

        const abrir = pagina.getByRole("button", { name: "Menú" });
        await abrir.click();
        expect(await pagina.locator("#enlaces").boundingBox()).toMatchObject({ width, height: 844 });
        await pagina.keyboard.press("Escape");
        expect(await pagina.locator("#enlaces").isVisible()).toBe(false);

        const img = pagina.locator(".objeto img");
        const primera = await img.getAttribute("src");
        await pagina.evaluate(() => {
          const s = document.querySelector<HTMLElement>(".objeto")!;
          scrollTo({ top: s.offsetTop + s.offsetHeight - innerHeight, behavior: "instant" });
        });
        await expect.poll(() => img.getAttribute("src")).not.toBe(primera);
        expect(errores, `ancho ${width}`).toEqual([]);
        await pagina.close();
      }
    } finally {
      await nav.close();
    }
  });
});
