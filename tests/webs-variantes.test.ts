/** Menú, llamado, pie y 404 de las webs: se eligen solos con los datos del negocio y no dejan a nadie sin menú (docs/DECISIONES.md). */
import { describe, expect, it } from "vitest";
import { CATALOGO } from "@/lib/webs/catalogo";
import { compilar } from "@/lib/webs/compilar";
import { TIPOS_SECCION, Web, type NegocioWeb } from "@/lib/webs/esquema";
import { noEncontrada } from "@/lib/webs/no-encontrada";
import { seccionesIniciales } from "@/lib/webs/textos";
import { anchoNombre, varianteInicial } from "@/lib/webs/variantes";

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
