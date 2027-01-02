import { describe, expect, it } from "vitest";
import { NuevaWeb } from "@/servicios/webs/disco";
import { enlaceSite, nombreDe, objetivoDe, pedidoDe, presetDe, rutaEditor } from "@/servicios/shady/sites";
import { paginaProducto } from "@/lib/webs/productos";
import es from "../mensajes/es/shady-sites.json";
import en from "../mensajes/en/shady-sites.json";
import { IDEAS } from "@/servicios/shady/sites";

describe("sites: de la descripción a una web", () => {
  it("saca un nombre corto", () => {
    expect(nombreDe("Quiero una página web para mi panadería La Espiga en Lima")).toBe("Panadería La Espiga");
    expect(nombreDe("")).toBe("Mi web");
    expect(nombreDe("  ... ", "My website")).toBe("My website");
  });
  it("adivina el tipo y el objetivo", () => {
    expect(presetDe("una cafetería con menú")).toBe("restaurante");
    expect(presetDe("algo cualquiera")).toBe("generico");
    expect(objetivoDe("web para mi boda")).toBe("evento");
    expect(objetivoDe("para vender mis productos")).toBe("vender");
    expect(objetivoDe("hola")).toBe("escriban");
  });
  it("el pedido lo acepta el esquema de Webs", () => {
    const p = pedidoDe("Un portafolio de fotografía con mis mejores trabajos");
    expect(() => NuevaWeb.parse(p)).not.toThrow();
    expect(p.objetivo).toBe("mostrar");
    expect(pedidoDe("x".repeat(900)).negocio.descripcion).toHaveLength(400);
  });
  it("rechaza lo vacío y arma el enlace del editor", () => {
    expect(() => pedidoDe("   ")).toThrow();
    expect(rutaEditor("a-1", true)).toBe("/webs/a-1/disenar?plantillas=1");
  });
  it("todas las ideas tienen texto en los dos idiomas", () => {
    for (const i of IDEAS) for (const m of [es, en]) { expect(m.idea[i]).toBeTruthy(); expect(m.ideaNombre[i]).toBeTruthy(); }
  });
});

describe("páginas de producto desde Sites", () => {
  const MIOS = [{ id: "mi-tienda", nombre: "Mi Tienda" }, { id: "delfin", nombre: "Delfín AI" }];
  const FICHA = { nombre: "Mi Tienda", que: "Vende café <en línea>", funciones: ["Recibe pedidos desde el teléfono", "Cobra al entregar"], web: "https://mitienda.com/" };

  it("sólo reconoce los productos de la persona, y sólo si la web es para ellos", () => {
    expect(pedidoDe("Crea una web para Mi Tienda", "es", MIOS)).toMatchObject({ producto: "mi-tienda", negocio: { nombre: "Mi Tienda" } });
    expect(pedidoDe("Una web como Mi Tienda para delfin", "es", MIOS).producto).toBe("delfin");
    expect(pedidoDe("Una web como Mi Tienda", "es", MIOS).producto).toBeUndefined();
    expect(pedidoDe("Un sitio para delfines", "es", MIOS).producto).toBeUndefined();
    expect(pedidoDe("Crea una web para Booka").producto).toBeUndefined();
    expect(() => NuevaWeb.parse(pedidoDe("Crea una web para Mi Tienda", "es", MIOS))).not.toThrow();
  });
  it("arma la página con lo que dice el repo y respeta los ajustes del pedido", () => {
    const d = paginaProducto(FICHA, 'Con título "Tu café" y botón "Pedir" en #fab911')!;
    expect(d.html).toContain("<h1>Tu café</h1>");
    expect(d.html).toContain('href="https://mitienda.com/">Pedir</a>');
    expect(d.html).toContain("Vende café &lt;en línea&gt;");
    expect(d.html.match(/<li>/g)).toHaveLength(2);
    expect(d.css).toContain("#fab911");
    expect(paginaProducto(FICHA, 'titular “<script>”')!.html).toContain("&lt;script&gt;");
  });
  it("no inventa contactos ni secciones que el repo no da", () => {
    const d = paginaProducto({ ...FICHA, funciones: [], web: "" }, "")!;
    expect(d.html).not.toMatch(/mailto:|href="https|id="funciones"|id="contacto"/);
    expect(paginaProducto({ ...FICHA, funciones: [], web: "" }, "ana@cafe.com")!.html).toContain("mailto:ana@cafe.com");
    expect(paginaProducto({ ...FICHA, que: "", funciones: [] }, "")).toBeNull();
  });
});

it("Sites distingue un enlace independiente de una idea con una referencia", () => {
  expect(enlaceSite(" farol.cr/producto ")?.href).toBe("https://farol.cr/producto");
  expect(enlaceSite("https://www.dimerso.com/es?q=1#inicio")?.href).toBe("https://www.dimerso.com/es?q=1#inicio");
  for (const texto of ["", "Mi negocio", "Crea una web como https://farol.cr", "correo@ejemplo.com", "javascript:alert(1)"])
    expect(enlaceSite(texto)).toBeNull();
});

it("separa una sola referencia pública sin perder las instrucciones ni admitir credenciales", async () => {
  const { separarReferencia } = await import("@/servicios/shady/sites");
  expect(separarReferencia("https://farol.cr/\nCrear para Booka")).toEqual({ enlace: "https://farol.cr/", instrucciones: "Crear para Booka" });
  expect(separarReferencia("Usa https://a:b@example.org/")).toBeNull();
  expect(separarReferencia("https://example.org/ https://farol.cr/")).toBeNull();
  expect(separarReferencia("https://farol.cr/")).toBeNull();
});
