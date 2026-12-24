import { describe, expect, it } from "vitest";
import { productosDe, valorDe } from "@/lib/productos-web";

const leer = (x: Partial<Parameters<typeof productosDe>[0]>) => productosDe({ url: "https://mitienda.com/tienda", texto: "", tarjetas: [], enlaces: [], datos: [], ...x });

describe("traer lo que vende una página", () => {
  it("entiende miles y decimales de cada país", () => {
    expect(["₡12 000", "₡12.000", "$1,299.50", "1.299,50 €", "$9 al mes", "$1,200"].map(valorDe)).toEqual([12000, 12000, 1299.5, 1299.5, 9, 1200]);
  });

  it("copia el precio como se ve, aunque la tienda mande centavos", () => {
    const datos = [JSON.stringify({ data: { products: [{ title: "Café molido", handle: "cafe", url: "/p/cafe", description: "<p>Tueste&nbsp;medio</p>", variants: [{ price: 1250000 }] }] } })];
    expect(leer({ texto: "Café molido ₡12 500 Agregar", datos })).toEqual([{ nombre: "Café molido", que: "Tueste medio", precio: "₡12 500", enlace: "https://mitienda.com/p/cafe" }]);
  });

  it("corta los nombres largos por palabra", () => {
    const nombre = `${"palabra ".repeat(9)}larguísima`;
    expect(leer({ tarjetas: [{ nombre, precio: "$5", enlace: "" }] })[0]!.nombre).toBe("palabra ".repeat(9).trim());
  });

  it("no toma lo que la página no muestra ni inventa la moneda", () => {
    const datos = [JSON.stringify([{ name: "Envío interno", price: 5 }, { name: "Taza", price: 7 }])];
    expect(leer({ texto: "Taza", datos })).toEqual([{ nombre: "Taza", que: "", precio: "", enlace: "" }]);
  });

  it("acepta lo que la página declara y respeta los decimales de WooCommerce", () => {
    const datos = [JSON.stringify({ "@graph": [{ "@type": "Product", name: "Bolso", offers: { price: "45.00", priceCurrency: "USD" } }] }), JSON.stringify([{ name: "Gorra", prices: { price: "2500", currency_code: "USD", currency_minor_unit: 2 } }]), "{roto"];
    expect(leer({ texto: "Gorra $25", datos }).map((p) => [p.nombre, p.precio])).toEqual([["Bolso", "USD 45"], ["Gorra", "$25"]]);
  });

  it("une la tarjeta con sus datos y no enlaza a otro sitio", () => {
    const datos = [JSON.stringify({ name: "Plan Pro", price: 29, description: "Para equipos", url: "https://otro.com/x" })];
    expect(leer({ texto: "Plan Pro $29 al mes", tarjetas: [{ nombre: "Plan Pro", precio: "$29 al mes", enlace: "" }], enlaces: [{ texto: "Plan Pro", href: "https://mitienda.com/pro" }], datos }))
      .toEqual([{ nombre: "Plan Pro", que: "Para equipos", precio: "$29 al mes", enlace: "https://mitienda.com/pro" }]);
  });
});
