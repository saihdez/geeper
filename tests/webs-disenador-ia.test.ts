import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearWeb, recursosIa, subirMedio } from "@/servicios/webs/disco";
import { limpiarHtmlIa, mapaTexto, PedidoIa, promptIa, RespuestaIa, revisarCambios, type Nodo, type Recursos } from "@/lib/webs/disenador-ia";
import { estilosNombrados } from "@/lib/webs/estilos-nombrados";
import { esDeshacer, nombrePieza } from "@/lib/webs/disenador-ia-nombres";

const MEDIO = "/api/webs/w1/medios/foto.webp";
const REC: Recursos = {
  bloques: [{ id: "geeper-whatsapp", nombre: "Botón de WhatsApp", categoria: "Básicos" }],
  paginas: [{ id: "evento", nombre: "Evento", descripcion: "Con cuenta regresiva" }],
  medios: [MEDIO],
  familias: ["Inter", "Lora"],
};
const NODOS: Nodo[] = [
  { id: "c1", padre: null, tipo: "pagina", tag: "body" },
  { id: "c2", padre: "c1", tipo: "default", tag: "section", clases: "portada" },
  { id: "c3", padre: "c2", tipo: "text", tag: "h1", texto: "Panadería Sol" },
  { id: "c4", padre: "c2", tipo: "image", tag: "img", src: "data:" },
  { id: "c5", padre: "c2", tipo: "link", tag: "a", texto: "Escríbenos", href: "#contacto" },
  { id: "c6", padre: "c1", tipo: "default", tag: "footer" },
];
const pedido = { nodos: NODOS, pantalla: "computadora" as const };
const revisar = (cambios: unknown[]) => revisarCambios(RespuestaIa.parse({ respuesta: "ok", cambios }), pedido, REC);

describe("revisarCambios", () => {
  it("acepta lo que nombra piezas que existen y lo describe en palabras simples", () => {
    const { cambios, descartados } = revisar([
      { tipo: "texto", id: "c3", texto: "Panadería Sol de Cartago" },
      { tipo: "estilo", id: "c3", estilos: [{ propiedad: "font-size", valor: "4rem" }, { propiedad: "color", valor: "var(--acento)" }], pantalla: "telefono" },
      { tipo: "mover", id: "c5", destino: "c3", donde: "antes" },
      { tipo: "imagen", id: "c4", src: MEDIO },
    ]);
    expect(descartados).toBe(0);
    expect(cambios.map((c) => c.tipo)).toEqual(["texto", "estilo", "mover", "imagen"]);
    expect(cambios[0]!.descripcion).toBe("Cambié el título «Panadería Sol» por «Panadería Sol de Cartago».");
    expect(cambios[1]).toMatchObject({ estilos: { "font-size": "4rem", color: "var(--acento)" }, pantalla: "telefono" });
    expect(cambios[1]!.descripcion).toContain("en el teléfono");
  });

  it("descarta piezas inventadas, la raíz y movimientos imposibles", () => {
    const { cambios, descartados } = revisar([
      { tipo: "texto", id: "c99", texto: "hola" },
      { tipo: "quitar", id: "c1" },
      { tipo: "mover", id: "c2", destino: "c3", donde: "dentro" },
      { tipo: "mover", id: "c2", destino: "c1", donde: "antes" },
      { tipo: "texto", id: "c4", texto: "una foto no lleva texto" },
      { tipo: "pagina", pagina: "inventada" },
      { tipo: "agregar", bloque: "no-existe" },
    ]);
    expect(cambios).toEqual([]);
    expect(descartados).toBe(7);
  });

  it("sólo deja estilos de la lista, sin código ni cosas de fuera", () => {
    const { cambios } = revisar([
      {
        tipo: "estilo",
        id: "c2",
        estilos: [
          { propiedad: "background-color", valor: "#123456" },
          { propiedad: "position", valor: "fixed" },
          { propiedad: "color", valor: "red;}body{display:none" },
          { propiedad: "background-image", valor: "url(https://otro.sitio/x.png)" },
          { propiedad: "font-family", valor: "Comic Sans MS" },
          { propiedad: "padding-block", valor: "5rem !important" },
        ],
      },
      { tipo: "estilo", id: "c2", estilos: [{ propiedad: "background-image", valor: `url("${MEDIO}")` }, { propiedad: "font-family", valor: '"Lora", serif' }] },
    ]);
    expect(cambios[0]).toMatchObject({ estilos: { "background-color": "#123456", "padding-block": "5rem" } });
    expect(Object.keys((cambios[0] as { estilos: object }).estilos)).toHaveLength(2);
    expect(cambios[1]).toMatchObject({ estilos: { "background-image": `url("${MEDIO}")`, "font-family": '"Lora", serif' } });
  });

  it("enlaces: sólo direcciones seguras; fotos: sólo las del negocio", () => {
    const { cambios, descartados } = revisar([
      { tipo: "enlace", id: "c5", href: "https://wa.me/50688888888" },
      { tipo: "enlace", id: "c5", href: "javascript:alert(1)" },
      { tipo: "imagen", id: "c4", src: "https://otro.sitio/foto.jpg" },
    ]);
    expect(cambios).toHaveLength(1);
    expect(cambios[0]!.descripcion).toBe("El botón o enlace «Escríbenos» ahora lleva a https://wa.me/50688888888.");
    expect(descartados).toBe(2);
  });

  it("agregar: un bloque de la lista, o HTML limpio; sin lugar va al final", () => {
    const { cambios } = revisar([
      { tipo: "agregar", bloque: "geeper-whatsapp", destino: "c2", donde: "despues" },
      { tipo: "agregar", html: '<section onclick="x()"><h2>Horarios</h2><script>alert(1)</script><p>Escribe aquí tus horarios</p></section>' },
      { tipo: "pagina", pagina: "evento" },
      { tipo: "estiloWeb", tema: "nocturno" },
    ]);
    expect(cambios[0]).toMatchObject({ tipo: "agregar", bloque: "geeper-whatsapp", destino: "c2", donde: "despues" });
    expect(cambios[1]).toMatchObject({ tipo: "agregar", donde: "dentro", html: "<section><h2>Horarios</h2><p>Escribe aquí tus horarios</p></section>" });
    expect(cambios[2]!.descripcion).toBe("Cambié toda la página por «Evento».");
    expect(cambios[3]).toMatchObject({ tipo: "estiloWeb", tema: "nocturno" });
  });
});

describe("lo que suele equivocar un modelo chico", () => {
  it("un dato raro no tira la respuesta entera: se entiende o se descarta ese cambio", () => {
    const r = RespuestaIa.parse({ respuesta: "ok", cambios: [
      { tipo: "estiloWeb", tema: "oscuro" },
      { tipo: "Estilo", id: "c2", estilos: [{ propiedad: "padding-block", valor: "6rem" }], pantalla: "phone" },
      { tipo: "mover", id: "c5", destino: "c3", donde: "arriba" },
      { tipo: "volar", id: "c2" },
    ] });
    const { cambios, descartados } = revisarCambios(r, { ...pedido, pedido: "en el celular dale más espacio, y pon el estilo oscuro" }, REC);
    expect(cambios[0]).toMatchObject({ tipo: "estiloWeb", tema: "nocturno" });
    expect(cambios[1]).toMatchObject({ tipo: "estilo", pantalla: "telefono" });
    expect(cambios[2]).toMatchObject({ tipo: "mover", donde: "antes" });
    expect(descartados).toBe(1);
  });

  it("si el pedido no nombra una pantalla, el cambio vale en todas", () => {
    const r = RespuestaIa.parse({ respuesta: "ok", cambios: [{ tipo: "estilo", id: "c2", estilos: [{ propiedad: "background-color", valor: "var(--acento)" }], pantalla: "computadora" }] });
    expect(revisarCambios(r, { ...pedido, pedido: "pon el fondo de la portada en mi color" }, REC).cambios[0]).toMatchObject({ pantalla: "todas" });
    expect(revisarCambios(r, { ...pedido, pedido: "sólo en la computadora, fondo en mi color" }, REC).cambios[0]).toMatchObject({ pantalla: "computadora" });
    expect(revisarCambios(r, { ...pedido, pedido: "más grande, y en el teléfono un poco más chico" }, REC).cambios[0]).toMatchObject({ pantalla: "todas" });
  });

  it("no cambia el estilo de toda la web si el pedido es de una sección", () => {
    const r = RespuestaIa.parse({ respuesta: "ok", cambios: [{ tipo: "estiloWeb", tema: "calido" }] });
    expect(revisarCambios(r, { ...pedido, pedido: "pon el fondo de la portada en mi color" }, REC).cambios).toEqual([]);
    expect(revisarCambios(r, { ...pedido, pedido: "quiero un estilo más cálido" }, REC).cambios).toHaveLength(1);
  });

  it("aplica los estilos nombrados aunque la IA no lo haga", () => {
    const nada = RespuestaIa.parse({ respuesta: "ok", cambios: [{ tipo: "estiloWeb", movimiento: "vivo" }, { tipo: "agregar", bloque: "geeper-whatsapp" }] });
    const con = (texto: string, nodos = NODOS) => revisarCambios(nada, { ...pedido, nodos, pedido: texto }, REC).cambios;
    const lista: Nodo[] = [...NODOS, { id: "u", padre: "c1", tipo: "default", tag: "ul", clases: "lista" }, ...["a", "b", "c"].map((id) => ({ id, padre: "u", tipo: "default", tag: "li" }))];
    expect(con("Bento Grid + Glassmorphism + Gradient Mesh", lista)).toMatchObject([{ tipo: "estiloWeb", tema: "cristal" }, { tipo: "mosaico", id: "u" }]);
    expect(con("Hazla con estilo neumorfismo")).toMatchObject([{ tipo: "estiloWeb", tema: "relieve" }]);
    expect(con("neumorphism y agrega mi WhatsApp")).toMatchObject([{ tipo: "estiloWeb", tema: "relieve" }, { tipo: "estiloWeb", movimiento: "vivo" }, { tipo: "agregar" }]);
    for (const t of ["quita el glassmorphism", "pon la portada en neumorphism", "vende mosaicos de cerámica", "un vidrio roto"]) expect(estilosNombrados(t), t).toBeNull();
    expect(estilosNombrados("pon esta web en glasmorfismo")).toMatchObject({ tema: "cristal", soloEso: true });
  });

  it("entiende los estilos por su nombre de diseño", () => {
    const rec = { ...REC, bloques: [...REC.bloques, { id: "geeper-beneficios-mosaico", nombre: "Beneficios (mosaico)", categoria: "Secciones de tu web" }] };
    for (const [nombre, tema] of [["glassmorphism", "cristal"], ["Gradient Mesh", "cristal"], ["vidrio", "cristal"], ["neumorphism", "relieve"], ["Neumorfismo", "relieve"]] as const) {
      const r = RespuestaIa.parse({ respuesta: "ok", cambios: [{ tipo: "estiloWeb", tema: nombre }, { tipo: "agregar", bloque: "geeper-beneficios-mosaico" }] });
      expect(revisarCambios(r, { ...pedido, pedido: `Bento Grid + estilo ${nombre}` }, rec).cambios, nombre).toMatchObject([{ tipo: "estiloWeb", tema }, { tipo: "agregar", bloque: "geeper-beneficios-mosaico" }]);
    }
  });
});

describe("limpiarHtmlIa", () => {
  it("quita código, enlaces peligrosos y fotos de fuera", () => {
    const h = limpiarHtmlIa(
      `<div><a href="javascript:x()">a</a><a href="tel:+506 8888">b</a><img src="https://x.y/z.png" onerror="x()"><img src="${MEDIO}"><iframe src="https://x"></iframe><p style="background:url(https://x)">t</p><p style="color:red">u</p></div>`,
      REC,
    );
    expect(h).not.toMatch(/javascript:|onerror|iframe|x\.y|url\(/);
    expect(h).toContain('href="tel:+506 8888"');
    expect(h).toContain(`src="${MEDIO}"`);
    expect(h).toContain("geeper-relleno");
    expect(h).toContain('<p style="color:red">u</p>');
  });
});

describe("el pedido a la IA", () => {
  let tmp: string;
  let antes: string | undefined;
  beforeAll(async () => {
    tmp = await fs.mkdtemp(path.join(os.tmpdir(), "geeper-webs-ia-"));
    antes = process.env.GEEPER_DATA;
    process.env.GEEPER_DATA = tmp;
  });
  afterAll(async () => {
    if (antes === undefined) delete process.env.GEEPER_DATA;
    else process.env.GEEPER_DATA = antes;
    await fs.rm(tmp, { recursive: true, force: true });
  });

  it("lleva los datos del negocio, la página, lo elegido y lo que se puede usar", async () => {
    const web = await crearWeb({ negocio: { nombre: "Panadería Sol", preset: "generico", idioma: "es", ciudad: "Cartago", whatsapp: "8888 8888" }, objetivo: "escriban" });
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=", "base64");
    await subirMedio(web.id, "pan.png", png);
    const { web: w, recursos } = await recursosIa(web.id);
    expect(recursos.bloques.length).toBeGreaterThan(10);
    expect(recursos.paginas.map((p) => p.id)).toContain("evento");
    expect(recursos.medios).toHaveLength(1);
    expect(recursos.medios[0]).toMatch(new RegExp(`^/api/webs/${web.id}/medios/`));
    const p = PedidoIa.parse({ pedido: "pon el título más grande", seleccion: "c3", nodos: NODOS, pantalla: "telefono" });
    const texto = promptIa(w, p, recursos);
    expect(texto).toContain("WhatsApp: 8888 8888");
    expect(texto).toContain("Ciudad: Cartago");
    expect(texto).toContain('c3 text/h1 "Panadería Sol" ← ELEGIDA');
    expect(texto).toContain("La persona está viendo: telefono");
    expect(texto).toContain(recursos.medios[0]);
    expect(texto.trimEnd().endsWith("PEDIDO DEL DUEÑO: pon el título más grande")).toBe(true);
  });

  it("el mapa marca la foto de ejemplo y sangra según dónde está cada pieza", () => {
    const m = mapaTexto(NODOS, null).split("\n");
    expect(m[0]).toBe("c1 pagina/body");
    expect(m[3]).toBe("    c4 image/img src=(foto de ejemplo)");
  });

  it("no acepta pedidos vacíos ni larguísimos", () => {
    expect(PedidoIa.safeParse({ pedido: " ", nodos: [] }).success).toBe(false);
    expect(PedidoIa.safeParse({ pedido: "x".repeat(601), nodos: [] }).success).toBe(false);
  });
});

describe("palabras", () => {
  it("nombra las piezas como las ve la persona", () => {
    expect(nombrePieza({ tipo: "default", tag: "section" })).toBe("la sección");
    expect(nombrePieza({ tipo: "text", tag: "p", texto: "Un texto bastante largo que no cabe entero en el nombre" })).toBe("el texto «Un texto bastante largo que no…»");
  });
  it("«deshaz» no necesita a la IA", () => {
    expect(esDeshacer("deshaz eso")).toBe(true);
    expect(esDeshacer("Vuelve como estaba")).toBe(true);
    expect(esDeshacer("deshazte del botón azul")).toBe(false);
    expect(esDeshacer("pon el título más grande")).toBe(false);
  });
});
