/** Menú, llamado, pie y 404 de las webs: se eligen solos con los datos del negocio y no dejan a nadie sin menú (docs/DECISIONES.md). */
import { describe, expect, it } from "vitest";
import { contraste, leerColor } from "@/lib/colores-marca";
import { aplicar } from "@/lib/webs/acciones";
import { CATALOGO, ESTILOS } from "@/lib/webs/catalogo";
import { compilar } from "@/lib/webs/compilar";
import { acentos } from "@/lib/webs/estilos-css";
import { TEMAS, TIPOS_SECCION, Web, type Datos, type IdTipo, type NegocioWeb } from "@/lib/webs/esquema";
import { noEncontrada } from "@/lib/webs/no-encontrada";
import { pendientes } from "@/lib/webs/revisar";
import { seccionesIniciales } from "@/lib/webs/textos";
import { anchoNombre, tonoLuz, varianteInicial } from "@/lib/webs/variantes";

const negocio: NegocioWeb = { nombre: "Lirio", preset: "servicios", idioma: "es", whatsapp: "8888 8888", correo: "hola@ejemplo.com" };
const web = (n: Partial<NegocioWeb> = {}, variantes: Record<string, string> = {}): Web => {
  const suyo = { ...negocio, ...n };
  return Web.parse({ version: 1, id: "lirio", negocio: suyo, objetivo: "escriban", estilo: { tema: "limpio" }, actualizada: "", secciones: seccionesIniciales(suyo, "escriban").map((s) => ({ ...s, variante: variantes[s.tipo] ?? s.variante })) });
};

describe("versiones de las secciones", () => {
  it("elige una que existe, siempre la misma para un negocio y no la misma para todos", () => {
    const nombres = ["Lirio", "Casa Quesada", "La Espiga", "Taller Mora", "Fuerza", "Panadería y repostería La Espiga Dorada"];
    for (const nombre of nombres) for (const tipo of TIPOS_SECCION) {
      const v = varianteInicial(tipo, { ...negocio, nombre });
      expect(varianteInicial(tipo, { ...negocio, nombre })).toBe(v);
      if (v) expect(CATALOGO[tipo].variantes).toContain(v);
    }
    expect(new Set(nombres.map((nombre) => varianteInicial("menu", { ...negocio, nombre }))).size).toBeGreaterThan(1);
    expect(varianteInicial("pie", { ...negocio, nombre: nombres.at(-1)! })).toBe("columnas");
  });

  it.each(["simple", "flotante", "centrado", "pantalla"])("el menú «%s» se puede abrir en el teléfono", (menu) => {
    const { cuerpo } = compilar(web({}, { menu }));
    expect(cuerpo).toMatch(/<button type="button" class="abrir" aria-expanded="false" aria-controls="enlaces">/);
    expect(cuerpo).toContain('<nav id="enlaces"');
  });

  it("sin nada que enlazar no deja un botón que abre un menú vacío", () => {
    const w = web({}, { menu: "simple" });
    expect(compilar({ ...w, secciones: w.secciones.filter((s) => CATALOGO[s.tipo].fija) }).cuerpo).not.toContain('class="abrir"');
  });

  it("muestra cada forma de escribir y, con una sola, vuelve a la franja", () => {
    const varios = compilar(web({}, { llamado: "contactos" })).cuerpo;
    expect(varios).toContain("<small>WhatsApp</small>8888 8888");
    expect(varios).toContain('href="mailto:hola@ejemplo.com"');
    expect(compilar(web({ correo: undefined }, { llamado: "contactos" })).cuerpo).not.toContain("llamado-contactos");
  });

  it("el nombre gigante mide por sus letras y sale escapado", () => {
    expect(anchoNombre("MAMMOTH")).toBeGreaterThan(anchoNombre("illicit") * 1.7);
    expect(compilar(web({ nombre: "A <b>" }, { pie: "gigante" })).cuerpo).toContain("A &lt;b&gt;</p>");
  });
});

const con = (tipo: IdTipo, datos: Datos, variante = CATALOGO[tipo].variantes[0]!, n: Partial<NegocioWeb> = {}): Web => {
  const w = web(n);
  return { ...w, secciones: [...w.secciones.filter((s) => s.tipo !== tipo).slice(0, -1), { id: tipo, tipo, variante, datos }, w.secciones.at(-1)!] };
};

describe("opiniones, equipo, fotos, aliados y lugar", () => {
  it.each(["opiniones", "equipo", "galeria", "aliados"] as const)("«%s» sale en cada versión, escapada, y sin datos no deja un hueco", (tipo) => {
    for (const v of CATALOGO[tipo].variantes) {
      const { cuerpo } = compilar(con(tipo, { items: [{ titulo: "Ana <b>", texto: "Muy <i>bien", imagen: "ana.webp" }] }, v));
      expect(cuerpo).toContain(`id="s-${tipo}"`);
      expect(cuerpo).toContain("Ana &lt;b&gt;");
      expect(cuerpo).not.toMatch(/Ana <b>|Muy <i>/);
    }
    expect(compilar(con(tipo, { items: [] })).cuerpo).not.toContain(`id="s-${tipo}"`);
  });

  it("en el equipo, quien no tiene foto muestra su inicial sólo si otros sí tienen", () => {
    const eva = { titulo: "Eva", texto: "" };
    expect(compilar(con("equipo", { items: [eva, { titulo: "Ana", texto: "", imagen: "ana.webp" }] })).cuerpo).toContain('aria-hidden="true">E</div>');
    expect(compilar(con("equipo", { items: [eva] })).cuerpo).not.toContain("inicial");
  });

  it("lo que nadie escribió queda como pendiente importante: Geeper no inventa opiniones ni personas", () => {
    for (const tipo of ["opiniones", "equipo", "aliados"] as const) {
      const w = aplicar(web(), { accion: "agregar", tipo });
      expect(pendientes(w).find((p) => p.seccion === tipo)).toMatchObject({ clave: "relleno", importante: true });
    }
  });

  it("la dirección agrega sola su parte, con enlace al mapa y sin incrustar nada de fuera", () => {
    const w = web({ direccion: "Calle 5 & Av. 2", ciudad: "Heredia" });
    const { cuerpo } = compilar(w);
    expect(cuerpo).toContain("https://www.google.com/maps/search/?api=1&amp;query=Lirio%2C%20Calle%205%20%26%20Av.%202%2C%20Heredia");
    expect(cuerpo).not.toContain("<iframe");
    expect(pendientes(w).some((p) => p.clave === "sinPuntos" && p.tipo === "lugar")).toBe(false);
    expect(web().secciones.some((s) => s.tipo === "lugar")).toBe(false);
    expect(pendientes(con("lugar", {})).map((p) => p.clave)).toContain("sinDireccion");
  });

  it("mostrar trabajos trae su parte de fotos y pide subirlas; sin ellas no sale", () => {
    const secciones = seccionesIniciales(negocio, "mostrar");
    const w = { ...web(), objetivo: "mostrar" as const, secciones };
    expect(pendientes(w).map((p) => p.clave)).toContain("sinFotos");
    expect(compilar(w).cuerpo).not.toContain("s-galeria");
  });

  it("las piezas con movimiento llegan con su código, y sólo ellas", () => {
    expect(compilar(con("galeria", { items: [{ titulo: "", texto: "", imagen: "a.webp" }] }, "desliza")).script).toContain(".g-desliza");
    expect(compilar(web()).script).not.toContain(".g-desliza");
  });
});

describe("franja, foto y portada «Luz»", () => {
  it("la franja sólo sale si dice algo", () => {
    const w = web();
    expect(compilar(w).cuerpo).not.toContain('class="franja"');
    expect(compilar(aplicar(w, { accion: "textos", seccion: "menu", datos: { sobretitulo: "Cerramos <el 24>" } })).cuerpo).toContain('<p class="franja">Cerramos &lt;el 24&gt;</p>');
  });

  it("la foto se pone y se quita, sólo en la portada", () => {
    const w = aplicar(web(), { accion: "foto", seccion: "portada", imagen: "yo.webp" });
    expect(compilar(w).cuerpo).toContain("medios/yo.webp");
    expect(compilar(aplicar(w, { accion: "foto", seccion: "portada", imagen: null })).cuerpo).not.toContain("yo.webp");
    expect(() => aplicar(w, { accion: "foto", seccion: "llamado", imagen: "yo.webp" })).toThrow(/portada/);
  });

  it.each(TEMAS)("«Luz» se lee en «%s» con cualquier color", (tema) => {
    for (const color of [undefined, "#c1121f", "#ffe600", "#052e16", "#ffffff", "#0a84ff"]) {
      const t = ESTILOS[tema], tono = tonoLuz(t, acentos(t, color).acento);
      for (const letra of [t.tinta, t.tenue]) expect(contraste(leerColor(letra)!, leerColor(tono)!), `${letra} sobre ${tono}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("404.html", () => {
  it("lleva todo adentro, habla el idioma de la web y ofrece volver y escribir", () => {
    const html = noEncontrada(web({ nombre: "A <b>" }), "");
    expect(html).not.toMatch(/<link|<script|src=/);
    expect(html).not.toContain("A <b>");
    expect(html).toContain('href="/"');
    expect(html).toContain("https://wa.me/50688888888");
    expect(noEncontrada(web({ idioma: "en" }), "")).toContain("This page doesn't exist");
  });
});
