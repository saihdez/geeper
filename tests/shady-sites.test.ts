import { describe, expect, it } from "vitest";
import { NuevaWeb } from "@/servicios/webs/disco";
import { enlaceSite, nombreDe, objetivoDe, pedidoDe, presetDe, rutaEditor } from "@/servicios/shady/sites";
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
  it("distingue el nombre de la referencia y respeta los ajustes del prompt", async () => {
    const { paginaProducto } = await import("@/lib/webs/productos");
    const pedido = pedidoDe('Una web como Farol para Booka con título "Reserva tu cita" y botón "Conocer Booka" en #fab911');
    expect(pedido.producto).toBe("booka");
    expect(pedido.negocio.nombre).toBe("Booka");
    const d = paginaProducto(pedido.producto!,pedido.negocio.descripcion!);
    expect(d.html).toContain("<h1>Reserva tu cita</h1>");
    expect(d.html).toContain(">Conocer Booka</a>");
    expect(d.css).toContain("#fab911");
    expect(d.html.match(/<section/g)).toHaveLength(8);
    expect(d.html).not.toContain("Una web como Farol");
  });
  it("conserva el contenido del asistente y escapa los textos del usuario", async () => {
    const { paginaProducto } = await import("@/lib/webs/productos");
    const pedido = pedidoDe('Crea un sitio para Delfín AI como Dimerso con titular “<script>”');
    expect(pedido.producto).toBe("delfin");
    const d = paginaProducto(pedido.producto!,pedido.negocio.descripcion!);
    expect(d.html).toContain("WhatsApp");
    expect(d.html).not.toContain("<script>");
    expect(d.html).toContain("&lt;script&gt;");
    expect(pedidoDe("Un sitio de fotografía de delfines").producto).toBeUndefined();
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
