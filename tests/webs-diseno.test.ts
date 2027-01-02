import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { strFromU8, unzipSync } from "fflate";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { revisarSitio, abrirDiseno, cambiarWeb, crearDesdeBase, crearWeb, deshacerWeb, dirWeb, guardarDiseno, hojaEditor, leerWeb, listarMedios, subirMedio, vistaPrevia, volverAlGuiado } from "@/servicios/webs/disco";
import { bloquesCatalogo, conMedios, familiasUsadas, limpiarDiseno, prefijoMedios } from "@/lib/webs/diseno";
import { pendientes } from "@/lib/webs/revisar";

/** «Con vida» separa el título en palabras: aquí se lee corrido. */
const sinPalabras = (html: string) => html.replace(/<span class="palabra"[^>]*>([^<]*)<\/span>/g, "$1");
const NEGOCIO = { nombre: "Taller <Sol>", preset: "generico" as const, idioma: "es", ciudad: "Cartago", whatsapp: "8888 8888" };
// 1×1 PNG.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");

let tmp: string;
let antes: string | undefined;
beforeAll(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), "geeper-webs-diseno-"));
  antes = process.env.GEEPER_DATA;
  process.env.GEEPER_DATA = tmp;
});
afterAll(async () => {
  if (antes === undefined) delete process.env.GEEPER_DATA;
  else process.env.GEEPER_DATA = antes;
  await fs.rm(tmp, { recursive: true, force: true });
});

const zipDe = async (id: string) => unzipSync(await fs.readFile(path.join(dirWeb(id), "sitio.zip")));

describe("diseño a mano: lo puro", () => {
  it("limpia lo que llega del editor: sin <body>, sin scripts ni on*, con medios relativos", () => {
    const id = "taller-abc123";
    const d = limpiarDiseno(
      {
        proyecto: {},
        html: `<body id="x"><h1 onclick="robar()">Hola</h1><script>alert(1)</script><a href="javascript:alert(1)">a</a><img src="http://127.0.0.1:3300${prefijoMedios(id)}foto.png"><img src="${prefijoMedios(id)}otra.webp"></body>`,
        css: `#a{background-image:url('${prefijoMedios(id)}fondo.jpg')}</style><script>`,
      },
      id,
    );
    expect(d.html).not.toMatch(/<body|script|onclick|javascript:/i);
    expect(d.html).toContain('src="medios/foto.png"');
    expect(d.html).toContain('src="medios/otra.webp"');
    expect(d.css).toContain("url('medios/fondo.jpg')");
    expect(d.css).not.toContain("</style");
  });

  it("cambia cada medio por lo que diga quien publica y deja los que no están", () => {
    expect(conMedios(`<img src="medios/a.png"><img src="medios/falta.png">`, (n) => (n === "a.png" ? "data:x" : null))).toBe(`<img src="data:x"><img src="medios/falta.png">`);
  });

  it("sólo suma las letras que el diseño nombra", () => {
    expect(familiasUsadas(`h1{font-family:"Bebas Neue", sans-serif}`, ["Inter", "Bebas Neue"])).toEqual(["Bebas Neue"]);
  });
});

describe("diseño a mano: en disco", () => {
  it("abre con la web guiada y bloques con los datos del negocio, escapados", async () => {
    const web = await crearWeb({ negocio: NEGOCIO, objetivo: "escriban" });
    const a = await abrirDiseno(web.id);
    expect(a.proyecto).toBeNull();
    expect(a.inicial).toContain("Taller &lt;Sol&gt;");
    const ids = a.bloques.map((b) => b.id);
    expect(ids).toContain("geeper-portada-centrada");
    expect(ids).toContain("geeper-portada-lateral");
    expect(ids).toContain("geeper-whatsapp");
    expect(ids).not.toContain("geeper-objeto-giro");
    expect(bloquesCatalogo(web, () => null).every((b) => typeof b.html !== "string" || !b.html.includes("<Sol>"))).toBe(true);
    expect(a.familias.length).toBeGreaterThan(3);
  });

  it("guarda el diseño, el sitio sale de él con el kit del estilo y vuelve al guiado sin perderlo", async () => {
    const web = await crearWeb({ negocio: NEGOCIO, objetivo: "escriban" });
    const foto = await subirMedio(web.id, "Mi Foto Bonita.PNG", PNG);
    expect(foto).toBe("mi-foto-bonita.png");
    expect(await subirMedio(web.id, "mi foto bonita.png", PNG)).toBe("mi-foto-bonita-2.png");
    expect(await listarMedios(web.id)).toEqual(["mi-foto-bonita-2.png", "mi-foto-bonita.png"]);

    await guardarDiseno(web.id, {
      proyecto: { pages: [] },
      html: `<body><section id="hecho"><h1>Hecho a mano</h1><img src="${prefijoMedios(web.id)}${foto}"></section></body>`,
      css: `#hecho{padding:4rem;font-family:"Bebas Neue", sans-serif}`,
    });
    expect((await leerWeb(web.id)).libre).toBe(true);
    expect(pendientes(await leerWeb(web.id)).every((p) => !p.seccion)).toBe(true);

    const zip = await zipDe(web.id);
    const html = strFromU8(zip["index.html"]!);
    expect(sinPalabras(html)).toContain("Hecho a mano");
    expect(html).toContain(`src="medios/${foto}"`);
    expect(html).not.toContain("<main>"); // la web guiada ya no está
    expect(zip[`medios/${foto}`]).toBeTruthy();
    expect(zip["medios/mi-foto-bonita-2.png"]).toBeUndefined();
    const css = strFromU8(zip["estilos.css"]!);
    expect(css).toContain("--acento");
    expect(css).toContain("#hecho{padding:4rem");
    expect(Object.keys(zip).some((k) => k.startsWith("fuentes/bebas-neue/"))).toBe(true);

    expect(await vistaPrevia(web.id)).toContain("data:image/png;base64,");
    expect((await abrirDiseno(web.id)).proyecto).toEqual({ pages: [] });

    // Cambiar el estilo desde el diseñador mantiene el diseño.
    await cambiarWeb(web.id, { accion: "estilo", tema: "nocturno" });
    expect(sinPalabras(strFromU8((await zipDe(web.id))["index.html"]!))).toContain("Hecho a mano");
    expect(await hojaEditor(web.id)).toContain("#0c0e13");

    await volverAlGuiado(web.id);
    expect((await leerWeb(web.id)).libre).toBe(false);
    expect(sinPalabras(strFromU8((await zipDe(web.id))["index.html"]!))).not.toContain("Hecho a mano");
    expect(await fs.readdir(path.join(dirWeb(web.id), "disenos-anteriores"))).toHaveLength(1);

    // «Deshacer» puede traer un web.json con libre: true sin diseño: sale la web guiada, no un error.
    await deshacerWeb(web.id);
    expect(strFromU8((await zipDe(web.id))["index.html"]!)).toContain("<main>");
  });

  it("rechaza lo que no es una imagen y los nombres raros", async () => {
    const web = await crearWeb({ negocio: NEGOCIO, objetivo: "escriban" });
    await expect(subirMedio(web.id, "virus.exe", PNG)).rejects.toThrow(/Sólo se pueden subir imágenes/);
    expect(await subirMedio(web.id, "../../ ¡ñandú!.svg", Buffer.from("<svg/>"))).toBe("nandu.svg");
    await expect(guardarDiseno(web.id, { proyecto: {}, html: 1, css: "" })).rejects.toThrow();
  });
});

describe("plantillas de página completa y cuenta regresiva", () => {
  it("cada plantilla se arma con los datos del negocio, escapados, y marca lo que falta escribir", async () => {
    const { armarPlantilla, IDS_PLANTILLA, RELLENO } = await import("@/lib/webs/plantillas");
    const web = await crearWeb({ negocio: { ...NEGOCIO, direccion: "Calle 1" }, objetivo: "evento" });
    for (const id of IDS_PLANTILLA) {
      const { html, css } = armarPlantilla(id, web, () => null);
      expect(html, id).toContain("Taller &lt;Sol&gt;");
      expect(html, id).not.toContain("<Sol>");
      expect(html, id).not.toMatch(/<script/i);
      expect(css, id).toContain(".g-cuenta");
      expect(RELLENO.test(html), id).toBe(true);
    }
    expect(armarPlantilla("evento", web, () => null).html).toContain('data-cuenta="');
    expect(armarPlantilla("restaurante", web, () => null).html).toContain("maps.google.com/maps?q=Calle%201%2C%20Cartago");
    // Con fotos propias no queda la de ejemplo.
    expect(armarPlantilla("portafolio", web, () => null, ["/api/webs/x/medios/a.png"]).html).not.toContain("geeper-relleno");
  });

  it("recomienda según el negocio y lo que quiere lograr", async () => {
    const { plantillaRecomendada } = await import("@/lib/webs/plantillas");
    const web = await crearWeb({ negocio: NEGOCIO, objetivo: "escriban" });
    expect(plantillaRecomendada(web)).toBe("servicios");
    expect(plantillaRecomendada({ ...web, objetivo: "evento" })).toBe("evento");
    expect(plantillaRecomendada({ ...web, negocio: { ...web.negocio, preset: "restaurante" } })).toBe("restaurante");
  });

  it("la vista previa de una plantilla es una página entera y no acepta nombres raros", async () => {
    const { vistaPlantilla } = await import("@/servicios/webs/disco");
    const web = await crearWeb({ negocio: NEGOCIO, objetivo: "lanzamiento" });
    const html = await vistaPlantilla(web.id, "lanzamiento");
    expect(html).toMatch(/^<!doctype html>/);
    expect(html).toContain("data-cuenta");
    expect(html).toContain("@font-face");
    await expect(vistaPlantilla(web.id, "../web")).rejects.toThrow(/plantilla/);
    expect((await abrirDiseno(web.id)).plantillas.find((p) => p.recomendada)?.id).toBe("lanzamiento");
  });

  it("antes de publicar avisa si quedan textos de ejemplo", async () => {
    const { armarPlantilla } = await import("@/lib/webs/plantillas");
    const { revisarDiseno } = await import("@/servicios/webs/disco");
    const web = await crearWeb({ negocio: NEGOCIO, objetivo: "escriban" });
    await guardarDiseno(web.id, { proyecto: {}, ...armarPlantilla("servicios", web, () => null) });
    expect((await revisarDiseno(await leerWeb(web.id))).relleno).toBe(true);
    expect(pendientes(await leerWeb(web.id), { relleno: true }).some((p) => p.importante && /ejemplo/.test(p.texto))).toBe(true);
    await guardarDiseno(web.id, { proyecto: {}, html: "<h1>Listo</h1>", css: "" });
    expect((await revisarDiseno(await leerWeb(web.id))).relleno).toBe(false);
  });

  it("la cuenta regresiva cuenta bien y el sitio trae su código", async () => {
    const { falta } = await import("@/lib/webs/disenador-cuenta");
    const { SCRIPT } = await import("@/lib/webs/estilos-css");
    const ahora = new Date("2027-01-01T10:00").getTime();
    expect(falta("2027-01-02T12:30", ahora)).toEqual({ d: 1, h: 2, m: 30, s: 0 });
    expect(falta("2026-01-01T00:00", ahora)).toEqual({ d: 0, h: 0, m: 0, s: 0 });
    expect(falta("no es fecha", ahora)).toBeNull();
    expect(SCRIPT).toContain("[data-cuenta]");
    const ids = bloquesCatalogo(await crearWeb({ negocio: NEGOCIO, objetivo: "escriban" }), () => null).map((b) => b.id);
    expect(ids).toContain("geeper-cuenta");
  });
});

it("recupera la cuadrícula antigua en memoria y respeta los diseños editados", async () => {
  const web = await crearWeb({ negocio: NEGOCIO, objetivo: "escriban" });
  const carpeta = dirWeb(web.id);
  const origen = { url: "https://example.org", titulo: "Taller", propia: true, fecha: web.actualizada };
  await fs.writeFile(path.join(carpeta, "web.json"), JSON.stringify({ ...web, libre: true, origen }));
  await fs.mkdir(path.join(carpeta, "referencia"));
  await fs.writeFile(path.join(carpeta, "referencia", "capture.json"), JSON.stringify({
    layouts: [{ width: 1440, page_w: 1440, blocks: [{ tag: "main", y: 0, h: 500, w: 1440 }] }],
    outline: [{ tag: "h1", text: "Título recuperado", depth: 2, box: { x: 80, y: 120, w: 800, h: 90 } }],
  }));
  const archivo = path.join(carpeta, "diseno.json");
  const viejo = {
    proyecto: {},
    html: '<section class="r-franja r-b0"><div class="r-dentro"><div class="r-columnas">Anterior</div></div></section>',
    css: "body{background:#050b1c;}.r-columnas{display:grid;gap:24px;grid-template-columns:repeat(auto-fit,1fr)}",
  };
  await fs.writeFile(archivo, JSON.stringify(viejo));
  expect(sinPalabras(await vistaPrevia(web.id))).toContain("Título recuperado");
  expect(await fs.readFile(archivo, "utf8")).toBe(JSON.stringify(viejo));
  await fs.writeFile(archivo, JSON.stringify({ ...viejo, proyecto: { pages: [] } }));
  expect(await vistaPrevia(web.id)).toContain("Anterior");
});

describe("web independiente a partir de una base", () => {
  it("recompila el sitio completo, conserva los medios y permite editar sin tocar el original", async () => {
    const base = await crearWeb({ negocio: NEGOCIO, objetivo: "mostrar" });
    const dir = dirWeb(base.id);
    await fs.mkdir(path.join(dir, "medios"), { recursive: true });
    await fs.writeFile(path.join(dir, "medios", "foto.png"), PNG);
    await fs.mkdir(path.join(dir, "paginas"));
    await fs.writeFile(path.join(dir, "paginas", "pagina-1.html.json"), JSON.stringify({
      proyecto: {}, html: '<a href="index.html">Inicio</a><h1>Servicios</h1>', css: "",
    }));
    await guardarDiseno(base.id, { proyecto: { foto: prefijoMedios(base.id) + "foto.png" }, html: '<a href="pagina-1.html">Ver</a><img src="medios/foto.png">', css: "" });
    await fs.writeFile(path.join(dir, "sitio.zip"), "caché vieja");
    const copia = await crearDesdeBase({ baseId: base.id, nombre: " Booka " });
    expect(copia.negocio.nombre).toBe("Booka");
    expect(copia.id).not.toBe(base.id);
    expect(copia.partida).toBe("copia");
    const sitio = path.join(dirWeb(copia.id), "sitio");
    await fs.appendFile(path.join(sitio, "pagina-1.html"), '<a href="mailto:otra@example.com">Contacto</a><p>₡9.900</p><a href="pagina-3.html#faq">FAQ</a><img src="medios/falta.png"><a href="https://example.com">Externo</a><script src="animacion.js"></script><p>ventas@example.com</p>');
    await fs.appendFile(path.join(sitio, "estilos.css"), ".fondo{background:url(medios/fondo-perdido.webp)}");
    const revision = await revisarSitio(copia);
    expect(revision.paginas).toHaveLength(2);
    expect(revision.paginas[0]?.faltan).toEqual(["medios/fondo-perdido.webp"]);
    expect(revision.paginas[1]).toMatchObject({ archivo: "pagina-1.html", contactos: ["otra@example.com", "ventas@example.com"], precios: true, externos: ["example.com"], faltan: ["pagina-3.html", "medios/falta.png", "animacion.js"] });
    expect((await abrirDiseno(copia.id)).proyecto).toEqual({ foto: prefijoMedios(copia.id) + "foto.png" });
    const zip = await zipDe(copia.id);
    expect(strFromU8(zip["pagina-1.html"]!)).toContain("Servicios");
    expect(strFromU8(zip["index.html"]!)).toContain("pagina-1.html");
    expect(Buffer.from(zip["medios/foto.png"]!)).toEqual(PNG);
    await guardarDiseno(copia.id, { proyecto: {}, html: "<p>Nueva portada</p>", css: "" });
    expect(await vistaPrevia(base.id)).not.toContain("Nueva portada");
    expect(await vistaPrevia(copia.id)).toContain("Nueva portada");
  });

  it("rechaza rutas externas, nombres vacíos y enlaces simbólicos", async () => {
    const base = await crearWeb({ negocio: NEGOCIO, objetivo: "mostrar" });
    expect(() => crearDesdeBase({ baseId: "../otra", nombre: "Sol" })).toThrow();
    expect(() => crearDesdeBase({ baseId: base.id, nombre: " " })).toThrow();
    await fs.symlink(path.join(dirWeb(base.id), "web.json"), path.join(dirWeb(base.id), "diseno.json"));
    await expect(crearDesdeBase({ baseId: base.id, nombre: "Sol" })).rejects.toThrow();
  });
});
