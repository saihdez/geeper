import { describe, expect, it } from "vitest";
import { NuevaWeb } from "@/servicios/webs/disco";
import { nombreDe, objetivoDe, pedidoDe, presetDe, rutaEditor } from "@/servicios/shady/sites";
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
