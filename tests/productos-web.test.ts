import { describe, expect, it } from "vitest";
import { duracionDe, filasPara, monedasAjenas, nombreCorto, valorDe, xlsx } from "@/lib/catalogo-web";
import { deShopify, deWoo, productosDe } from "@/lib/productos-web";
import { strFromU8, unzipSync } from "fflate";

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
    expect(nombreCorto(nombre)).toBe("palabra ".repeat(9).trim());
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

describe("el catálogo de una tienda, para Farol y Booka", () => {
  const farol = { cambios: {}, cabys: "", minutos: 60 };

  it("lee Shopify con una fila por variante y WooCommerce con sus decimales", () => {
    const s = deShopify([{ title: "Camisa", handle: "camisa", product_type: "Ropa", body_html: "<p>Lino</p>", variants: [{ title: "M", sku: "C-M", price: "12500.00", barcode: "0744123000017" }, { title: "L", sku: "C-L", price: "13000.00" }] }], "₡", "https://t.com");
    expect(s.map((p) => [p.nombre, p.sku, p.codigo, p.precio, p.categoria])).toEqual([["Camisa - M", "C-M", "0744123000017", "₡12500", "Ropa"], ["Camisa - L", "C-L", undefined, "₡13000", "Ropa"]]);
    expect(deWoo([{ name: "Bolso &amp; correa", permalink: "https://t.com/b", sku: "B1", prices: { price: "4550", currency_symbol: "$", currency_minor_unit: 2 }, categories: [{ name: "Bolsos" }] }])[0]).toMatchObject({ nombre: "Bolso & correa", precio: "$45.5", sku: "B1", categoria: "Bolsos" });
  });

  it("reconoce cuánto dura un servicio y no confunde un envío", () => {
    expect(["Corte 45 min ₡8 000", "Tinte 1 h 30 min", "2 horas", "Entrega en 24 h", "Corte"].map(duracionDe)).toEqual([45, 90, 120, undefined, undefined]);
  });

  it("nunca pasa dólares como colones", () => {
    const l = [{ nombre: "A", que: "", precio: "$25", enlace: "" }, { nombre: "B", que: "", precio: "CRC 1 500", enlace: "" }, { nombre: "C", que: "", precio: "", enlace: "" }];
    expect(monedasAjenas(l)).toEqual(["$"]);
    expect(filasPara("farol", l, farol).slice(1).map((f) => f[3])).toEqual([null, 1500, null]);
    expect(filasPara("bookaServicios", l, { ...farol, cambios: { $: 510 } }).slice(1).map((f) => [f[1], f[2]])).toEqual([[60, 12750], [60, 1500], [60, null]]);
  });

  it("el Excel general conserva el precio y la moneda de la página", () => {
    const l = [{ nombre: "A", que: "Rica", precio: "$25.50", enlace: "https://t.com/a" }, { nombre: "B", que: "", precio: "", enlace: "" }];
    expect(filasPara("general", l, farol).slice(1)).toEqual([["A", "Rica", 25.5, "$", null, null, null, "https://t.com/a"], ["B", null, null, null, null, null, null, null]]);
  });

  it("para Booka baja los productos con las columnas de su importador", () => {
    const l = [{ nombre: "Shampoo (250 ml)", que: "", precio: "₡8 500", enlace: "", sku: "SH-1" }];
    expect(filasPara("booka", l, { ...farol, cabys: "3532100000000" })).toEqual([["Producto", "SKU", "Precio con IVA", "CABYS"], ["Shampoo (250 ml)", "SH-1", 8500, "3532100000000"]]);
  });

  it("escribe códigos y fórmulas como texto", () => {
    const hoja = strFromU8(unzipSync(xlsx([["=1+1 <b>", "0074", 5, null]]))["xl/worksheets/sheet1.xml"]!);
    expect(hoja).toContain('t="inlineStr"><is><t xml:space="preserve">=1+1 &lt;b&gt;</t>');
    expect(hoja).toContain(">0074</t>");
    expect(hoja).toContain('<c r="C1"><v>5</v></c>');
  });
});
