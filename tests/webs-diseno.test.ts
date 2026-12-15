import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { strFromU8, unzipSync } from "fflate";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { abrirDiseno, cambiarWeb, crearWeb, deshacerWeb, dirWeb, guardarDiseno, hojaEditor, leerWeb, listarMedios, subirMedio, vistaPrevia, volverAlGuiado } from "@/lib/webs/disco";
import { bloquesCatalogo, conMedios, familiasUsadas, limpiarDiseno, prefijoMedios } from "@/lib/webs/diseno";
import { pendientes } from "@/lib/webs/revisar";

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
    expect(html).toContain("Hecho a mano");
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
    expect(strFromU8((await zipDe(web.id))["index.html"]!)).toContain("Hecho a mano");
    expect(await hojaEditor(web.id)).toContain("#0c0e13");

    await volverAlGuiado(web.id);
    expect((await leerWeb(web.id)).libre).toBe(false);
    expect(strFromU8((await zipDe(web.id))["index.html"]!)).not.toContain("Hecho a mano");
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
