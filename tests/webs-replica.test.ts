import { zlibSync } from "fflate";
import { describe, expect, it } from "vitest";
import { Web } from "@/lib/webs/esquema";
import { limpiarDiseno } from "@/lib/webs/diseno";
import { RELLENO } from "@/lib/webs/plantillas";
import { analizar, Captura, familiaParecida, fondoDeFoto, franjas, replica, seccionesParecidas, tituloLimpio } from "@/lib/webs/replica";

// Lo que devolvió Craft Anything 0.6.1 (web_site_capture, sala limpia) para una página de prueba, recortado.
const nodo = (tag: string, depth: number, box: [number, number, number, number], extra: Record<string, string> = {}) => ({ tag, depth, box: { x: box[0], y: box[1], w: box[2], h: box[3] }, color: "#3b2a1a", font: "16px 400", ...extra });
const CRUDA = {
  title: "Inicio | La Espiga — Panadería",
  url: "https://la-espiga.example/",
  text: "La Espiga Menú Contacto Pan recién horneado cada mañana Masa madre, sin apuros. Haz tu pedido Lo más pedido Baguette Crujiente.",
  design: {
    backgrounds: [{ count: 3, value: "#ffffff" }, { count: 1, value: "#fffaf0" }, { count: 1, value: "#3b2a1a" }, { count: 1, value: "#d97706" }],
    text_colors: [{ count: 10, value: "#3b2a1a" }, { count: 2, value: "#ffffff" }, { count: 2, value: "#0000ee" }],
    fonts: [{ count: 14, value: "Georgia" }],
    radii: [{ count: 3, value: "12px" }, { count: 1, value: "999px" }],
    shadows: [{ count: 3, value: "rgba(0, 0, 0, 0.133) 0px 4px 12px 0px" }],
    max_widths: [],
  },
  layouts: [{
    width: 1440, page_w: 1440,
    blocks: [
      { background: "#3b2a1a", h: 66, pad: [24, 48, 24, 48], per_row: 1, tag: "header", w: 1440, y: 0 },
      { h: 319, heading: "Pan recién horneado cada mañana", pad: [64, 48, 64, 48], per_row: 1, tag: "section", w: 1440, y: 66 },
      { h: 336, heading: "Lo más pedido", pad: [64, 48, 64, 48], per_row: 3, tag: "section", w: 1440, y: 385 },
    ],
  }],
  outline: [
    nodo("header", 2, [0, 0, 1440, 66], { background: "#3b2a1a", color: "#ffffff" }),
    nodo("strong", 3, [48, 24, 80, 18], { text: "La Espiga", color: "#ffffff" }),
    nodo("a", 4, [1284, 24, 46, 17], { text: "Menú", href: "https://la-espiga.example/", color: "#ffffff" }),
    nodo("a", 4, [1334, 24, 58, 17], { text: "Contacto", href: "https://la-espiga.example/", color: "#ffffff" }),
    nodo("section", 2, [0, 66, 1440, 319]),
    nodo("h1", 3, [48, 168, 1344, 64], { text: "Pan recién horneado cada mañana", font: "56px 700" }),
    nodo("p", 3, [48, 269, 1344, 18], { text: "Masa madre, sin apuros." }),
    nodo("a", 3, [48, 291, 138, 41], { text: "Haz tu pedido", background: "#d97706", color: "#ffffff", href: "https://la-espiga.example/" }),
    nodo("section", 2, [0, 385, 1440, 336]),
    nodo("h2", 3, [48, 469, 1344, 27], { text: "Lo más pedido", font: "24px 700" }),
    nodo("h3", 5, [72, 559, 384, 22], { text: "Baguette", font: "18.72px 700" }),
    nodo("p", 5, [72, 599, 384, 18], { text: "Crujiente." }),
    nodo("h3", 5, [528, 559, 384, 22], { text: "Croissant", font: "18.72px 700" }),
    nodo("p", 5, [528, 599, 384, 18], { text: "De mantequilla." }),
    nodo("h3", 5, [984, 559, 384, 22], { text: "Pan de masa madre", font: "18.72px 700" }),
    nodo("p", 5, [984, 599, 384, 18], { text: "48 horas." }),
    nodo("footer", 2, [0, 737, 1440, 18]),
    nodo("p", 3, [0, 737, 1440, 18], { text: "Av. Siempre Viva 123 · 555-1234" }),
  ],
};
const captura = Captura.parse(CRUDA);
const FAMILIAS = ["Inter", "DM Sans", "Playfair Display", "Merriweather", "Oswald", "Bebas Neue", "Space Grotesk", "Poppins"];
const negocio = { nombre: "Pan de Ana", preset: "restaurante" as const, idioma: "es", whatsapp: "+50688887777" };

/** Un PNG RGB de `ancho`×`alto` pintado con `pintar` (sin CRC: el lector no lo mira). */
function png(ancho: number, alto: number, pintar: (x: number, y: number) => [number, number, number]): Uint8Array {
  const filas = new Uint8Array(alto * (ancho * 3 + 1));
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) filas.set(pintar(x, y), y * (ancho * 3 + 1) + 1 + x * 3);
  const trozo = (tipo: string, datos: Uint8Array) => {
    const b = new Uint8Array(12 + datos.length);
    new DataView(b.buffer).setUint32(0, datos.length);
    b.set([...tipo].map((c) => c.charCodeAt(0)), 4);
    b.set(datos, 8);
    return b;
  };
  const ihdr = new Uint8Array(13);
  new DataView(ihdr.buffer).setUint32(0, ancho);
  new DataView(ihdr.buffer).setUint32(4, alto);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const partes = [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), trozo("IHDR", ihdr), trozo("IDAT", zlibSync(filas)), trozo("IEND", new Uint8Array())];
  const out = new Uint8Array(partes.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of partes) { out.set(p, o); o += p.length; }
  return out;
}

describe("replica: leer la captura del replicador", () => {
  it("tolera campos que faltan o cambian de forma", () => {
    const c = Captura.parse({ title: 3, outline: [{ tag: "h1", box: "x" }], design: { fonts: "Arial" } });
    expect(c.title).toBe("");
    expect(c.outline[0]!.box).toEqual({ x: 0, y: 0, w: 0, h: 0 });
    expect(c.design.fonts).toEqual([]);
    expect(() => replica(c, { propia: false, negocio, objetivo: "escriban", familias: FAMILIAS })).not.toThrow();
  });

  it("toma el color de fondo más repetido de la foto", () => {
    const foto = png(120, 80, (x, y) => (y < 10 ? [59, 42, 26] : x > 100 ? [217, 119, 6] : [255, 250, 240]));
    expect(fondoDeFoto(foto)).toBe("#fffaf0");
    expect(fondoDeFoto(new Uint8Array([1, 2, 3]))).toBeNull();
  });

  it("deduce estilo, color principal y letras", () => {
    const a = analizar(captura, { fondo: "#fffaf0", familias: FAMILIAS });
    expect(a.tema).toBe("calido");
    expect(a.acento).toBe("#d97706");
    expect(a.tinta).toBe("#3b2a1a");
    expect(a.letras).toEqual({ texto: "Merriweather", titulos: "Playfair Display" });
    expect(analizar(Captura.parse({ ...CRUDA, design: { ...CRUDA.design, fonts: [{ count: 1, value: "Inter" }] } }), { fondo: "#0c0e13", familias: FAMILIAS }).tema).toBe("nocturno");
  });

  it("limpia el título y busca la letra parecida", () => {
    expect(tituloLimpio("Inicio | La Espiga — Panadería")).toBe("La Espiga");
    expect(familiaParecida("'Bebas Neue', sans-serif", FAMILIAS, true)).toBe("Bebas Neue");
    expect(familiaParecida("Helvetica Neue", FAMILIAS, false)).toBe("Inter");
    expect(familiaParecida("League Gothic", FAMILIAS, true)).toBe("Bebas Neue");
  });

  it("encuentra las franjas, también el pie que Craft no midió", () => {
    const f = franjas(captura);
    expect(f.map((x) => x.tag)).toEqual(["header", "section", "section", "footer"]);
    expect(f[2]!.porFila).toBe(3);
    expect(f[2]!.hojas.filter((n) => n.tag === "h3")).toHaveLength(3);
  });
});

describe("replica: la web para el editor a mano", () => {
  it("si no es suya: sin sus textos ni enlaces, con los datos del negocio", () => {
    const r = replica(captura, { propia: false, negocio, objetivo: "escriban", familias: FAMILIAS, fondo: "#fffaf0" });
    for (const copia of ["Pan recién horneado", "Masa madre", "Baguette", "Siempre Viva", "la-espiga.example", "Haz tu pedido"]) expect(r.html).not.toContain(copia);
    expect(r.html).toContain("Pan de Ana");
    expect(r.html).toContain("https://wa.me/50688887777");
    expect(RELLENO.test(r.html)).toBe(true);
    // Mismo orden y forma: tres columnas en tarjetas, botón con su color, fondo y letras.
    expect(r.html.match(/class="r-tarjeta"/g)).toHaveLength(3);
    expect(r.html).toContain("background:#d97706");
    expect(r.css).toContain("background:#fffaf0");
    expect(r.css).toContain('"Playfair Display"');
    expect(r.html.indexOf("<header")).toBeLessThan(r.html.indexOf("<footer"));
  });

  it("si es suya: conserva sus textos, pero no enlaces a la original", () => {
    const r = replica(captura, { propia: true, negocio, objetivo: "escriban", familias: FAMILIAS });
    expect(r.html).toContain("Pan recién horneado cada mañana");
    expect(r.html).toContain("Croissant");
    expect(r.html).toContain("Haz tu pedido");
    expect(r.html).not.toContain("la-espiga.example");
  });

  it("escapa lo que viene de la página y pasa la limpieza del editor", () => {
    const mala = Captura.parse({ ...CRUDA, outline: [...CRUDA.outline, nodo("p", 3, [48, 300, 600, 18], { text: '<script>alert(1)</script><img onerror="x">' })] });
    const r = replica(mala, { propia: true, negocio, objetivo: "escriban", familias: FAMILIAS });
    expect(r.html).not.toMatch(/<script|<img onerror/);
    expect(r.html).toContain("&lt;script&gt;");
    // Una réplica normal sale igual de la limpieza que hace el editor al guardar.
    const normal = replica(captura, { propia: true, negocio, objetivo: "escriban", familias: FAMILIAS });
    expect(limpiarDiseno({ proyecto: {}, html: normal.html, css: normal.css }, "web-1").html).toBe(normal.html);
  });
});

describe("replica: la web guiada que se le parece", () => {
  it("menú, portada, beneficios en tarjetas, llamado y pie, válidos para el esquema", () => {
    const s = seccionesParecidas(captura, { propia: false, negocio, objetivo: "escriban" });
    expect(s.map((x) => x.tipo)).toEqual(["menu", "portada", "beneficios", "llamado", "pie"]);
    expect(s.find((x) => x.tipo === "beneficios")!.variante).toBe("tarjetas");
    expect(s.find((x) => x.tipo === "portada")!.borrador).toBe(true);
    const web = Web.parse({ version: 1, id: "pan-1", negocio, objetivo: "escriban", estilo: { tema: "calido" }, secciones: s, actualizada: "x" });
    expect(web.secciones).toHaveLength(5);
  });

  it("si es suya, copia títulos y puntos", () => {
    const s = seccionesParecidas(captura, { propia: true, negocio, objetivo: "escriban" });
    const b = s.find((x) => x.tipo === "beneficios")!;
    expect(b.datos.items?.map((i) => i.titulo)).toEqual(["Baguette", "Croissant", "Pan de masa madre"]);
    expect(b.datos.items?.[0]!.texto).toBe("Crujiente.");
    expect(b.borrador).toBeUndefined();
    expect(s.find((x) => x.tipo === "portada")!.datos.titulo).toBe("Pan recién horneado cada mañana");
  });
});

describe("réplicas de páginas con secciones anidadas", () => {
  const secciones = [
    { tag: "section", y: 0, w: 1440, h: 800, pad: [80,60,40,60], per_row: 1 },
    { tag: "section", y: 800, w: 1440, h: 800, pad: [60,60,40,60], per_row: 2 },
  ];
  const pagina = Captura.parse({
    layouts: [
      { width: 1440, page_w: 1440, blocks: [{ tag: "main", y: 0, w: 1440, h: 1600, per_row: 2 }, ...secciones] },
      { width: 390, page_w: 390, blocks: secciones.map(b => ({ ...b, w: 390, pad: [48,30,32,30] })) },
    ],
    design: { radii: [{ value: "50%", count: 33 }, { value: "16px", count: 5 }], backgrounds: [{ value: "#46d39a", count: 6 }] },
    outline: [
      nodo("a", 2, [10,850,140,35], { text: "Saltar al contenido" }),
      nodo("header", 2, [0,900,1440,68]), nodo("a", 3, [50,920,120,32], { text: "Estudio" }),
      nodo("main", 2, [0,0,1440,1600]),
      nodo("section", 3, [0,0,1440,800]),
      nodo("p", 4, [970,160,400,96], { text: "A la derecha" }),
      nodo("a", 4, [60,175,230,40], { text: "Productos", background: "#eef2fa14" }),
      nodo("h1", 4, [60,500,1320,176], { text: "Un negocio", font: "88px 300" }),
      nodo("section", 3, [0,800,1440,800]),
      nodo("h2", 4, [60,890,630,180], { text: "Soluciones" }),
      nodo("p", 4, [60,1200,420,60], { text: "Primera parte" }),
      nodo("p", 4, [700,1200,400,60], { text: "Segunda parte" }),
      nodo("section", 2, [20,900,430,180]),
      nodo("h2", 3, [40,940,350,30], { text: "Cookies de analítica" }),
      nodo("button", 3, [60,990,90,35], { text: "Aceptar" }),
    ],
  });
  it("separa el encabezado flotante, descarta la capa de cookies y no confunde el contenedor con una fila", () => {
    const f = franjas(pagina);
    expect(f.map(x => x.tag)).toEqual(["header", "section", "section"]);
    expect(f.map(x => x.hojas.map(n => n.text))).toEqual([["Estudio"], ["A la derecha", "Productos", "Un negocio"], ["Soluciones", "Primera parte", "Segunda parte"]]);
  });
  it("mantiene la portada que está directamente en main antes de las secciones", () => {
    const c = Captura.parse({
      layouts: [{ width: 1440, page_w: 1440, blocks: [{ tag: "main", y: 0, w: 1440, h: 1600 }, secciones[1]] }],
      outline: [
        nodo("main", 2, [0,0,1440,1600]),
        nodo("h1", 3, [60,100,900,100], { text: "Portada" }),
        nodo("section", 3, [0,800,1440,800]),
        nodo("p", 4, [60,900,600,80], { text: "Detalles" }),
      ],
    });
    expect(franjas(c).map(f => f.hojas[0]?.text)).toEqual(["Portada", "Detalles"]);
  });
  it("conserva las filas, transparencias y espaciado móvil sin convertir todo en tarjetas", () => {
    const r = replica(pagina, { propia: true, negocio, objetivo: "escriban", familias: FAMILIAS, fondo: "#050b1c" });
    expect(r.html).not.toMatch(/r-tarjeta|Saltar al contenido|Cookies de analítica/);
    expect(r.html).toContain("#eef2fa14");
    expect(r.css).not.toContain("border-radius:50%");
    expect(r.css).toContain("48px 30px 32px 30px");
    expect(r.html).toContain('class="r-filas"');
  });
});

describe("réplica (caracterización)", () => {
  const opciones = { negocio, objetivo: "escriban" as const, familias: FAMILIAS };
  const bloque = (tag: string, y: number, h: number, mas = {}) => ({ tag, y, h, w: 1440, pad: [], per_row: 1, ...mas });
  const pagina = (blocks: object[], outline: object[]) => Captura.parse({ layouts: [{ width: 1440, page_w: 1440, blocks }], outline });

  it.each([true, false])("la página de prueba completa (propia=%s)", (propia) => {
    const r = replica(captura, { ...opciones, propia });
    expect(r.html).toMatchSnapshot();
    expect(r.css).toMatchSnapshot();
  });

  it("sin nada que copiar deja una portada de partida", () => {
    const r = replica(pagina([], []), { ...opciones, propia: true });
    expect(r.html).toContain("<h1>Pan de Ana</h1>");
    expect(r.css).toContain(".r-b0{padding:80px 24px}");
  });

  it("foto al lado del texto, a la izquierda o a la derecha, y texto centrado", () => {
    const r = replica(pagina([bloque("section", 200, 300, { background: "#112233" }), bloque("section", 500, 300), bloque("footer", 800, 200)], [
      nodo("h2", 3, [700, 220, 500, 40], { text: "Derecha" }), nodo("img", 3, [100, 220, 400, 200]),
      nodo("h2", 3, [100, 520, 300, 40], { text: "Izquierda" }), nodo("picture", 3, [700, 520, 400, 200]), nodo("img", 4, [700, 520, 400, 200]),
      nodo("h3", 3, [570, 820, 300, 40], { text: "Centro" }),
    ]), { ...opciones, propia: true });
    expect(r.html).toMatchSnapshot();
    expect(r.css).toMatchSnapshot();
  });

  it("el encabezado va encima de la portada sólo si nada de ella queda debajo", () => {
    const con = (y: number) => replica(pagina([bloque("header", 0, 80), bloque("section", 0, 600)], [
      nodo("header", 1, [0, 0, 1440, 80]), nodo("a", 2, [40, 20, 80, 20], { text: "Marca" }),
      nodo("section", 1, [0, 0, 1440, 600]), nodo("h1", 2, [40, y, 600, 60], { text: "Portada" }),
    ]), { ...opciones, propia: true }).css;
    expect(con(200)).toContain("position:absolute");
    expect(con(40)).not.toContain("position:absolute");
  });

  it("omite avisos, menús flotantes, imágenes diminutas o enormes y lo ya dicho por su párrafo", () => {
    const f = franjas(pagina([bloque("section", 0, 900)], [
      nodo("section", 1, [0, 0, 1440, 900]),
      nodo("div", 2, [0, 0, 400, 100], { role: "dialog" }), nodo("p", 3, [10, 10, 100, 20], { text: "Diálogo" }),
      nodo("div", 2, [0, 0, 400, 100], { role: "alertdialog" }), nodo("p", 3, [10, 10, 100, 20], { text: "Alerta" }),
      nodo("div", 2, [0, 0, 400, 100], { id: "cookie-bar" }), nodo("p", 3, [10, 10, 100, 20], { text: "Aviso" }),
      nodo("nav", 2, [0, 0, 60, 400]), nodo("a", 3, [5, 10, 50, 20], { text: "Lateral" }),
      nodo("div", 2, [0, 0, 400, 100], { role: "group", text: "Activar sonido" }), nodo("button", 3, [10, 10, 100, 20], { text: "Sonido" }),
      nodo("img", 2, [0, 0, 1600, 300]), nodo("img", 2, [0, 0, 20, 20]), nodo("img", 2, [40, 40, 300, 200]),
      nodo("p", 2, [40, 300, 600, 60], { text: "Lee la guía completa" }), nodo("a", 3, [80, 310, 60, 20], { text: "guía" }),
      nodo("a", 2, [40, 400, 60, 20], { text: "guía" }), nodo("p", 2, [40, 500, 60, 20]), nodo("p", 2, [40, 500, 0, 20], { text: "Nada" }),
      nodo("p", 2, [40, 2000, 60, 20], { text: "Heredada" }),
    ]));
    expect(f).toHaveLength(1);
    expect(f[0]!.hojas.map((n) => n.text ?? n.tag)).toEqual(["img", "Lee la guía completa", "guía", "Heredada"]);
  });

  it("reparte main en huecos entre secciones y suma los marcos anchos sin medir", () => {
    const f = franjas(pagina([bloque("main", 100, 1000, { background: "#eeeeee" }), bloque("section", 300, 200), bloque("section", 700, 200)], [
      nodo("nav", 5, [0, 0, 1440, 60]), nodo("a", 6, [40, 20, 80, 20], { text: "Menú" }),
      ...[150, 350, 550, 750, 950].map((y) => nodo("p", 3, [40, y, 500, 20], { text: `y${y}` })),
      nodo("footer", 2, [0, 1100, 1440, 80]), nodo("p", 3, [40, 1120, 500, 20], { text: "Pie" }),
    ]));
    expect(f.map((x) => [x.tag, x.y, x.h, x.fondo, x.hojas.length])).toMatchInlineSnapshot(`
      [
        [
          "nav",
          0,
          60,
          undefined,
          1,
        ],
        [
          "main",
          100,
          200,
          "#eeeeee",
          1,
        ],
        [
          "section",
          300,
          200,
          undefined,
          1,
        ],
        [
          "main",
          500,
          200,
          "#eeeeee",
          1,
        ],
        [
          "section",
          700,
          200,
          undefined,
          1,
        ],
        [
          "main",
          900,
          200,
          "#eeeeee",
          1,
        ],
        [
          "footer",
          1100,
          80,
          undefined,
          1,
        ],
      ]
    `);
  });
});
