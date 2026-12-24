import { expect, it } from "vitest";
import { Producto } from "@/lib/marketing/esquema";
import { respuestasWhatsapp } from "@/lib/marketing/respuestas-whatsapp";

const negocio = { nombre: "Pan de Ana", enlace: "https://pandeana.com", ciudad: "Heredia" };
const producto = (id: string, x: object) => Producto.parse({ id, nombre: "Pan de masa madre", ...x });

it("sólo da los precios guardados y nunca repite un atajo", () => {
  const r = respuestasWhatsapp(negocio, { catalogo: [
    producto("a", { que: "Hecho cada mañana", precio: "₡3 500" }), producto("b", {}), producto("c", { nombre: "Precios", precio: "₡1" }), producto("d", { nombre: "Agotado", precio: "₡9", activo: false }),
  ] });
  const precios = r.find((x) => x.tipo === "precios")!.texto;
  expect(precios).toContain("Pan de masa madre: ₡3 500");
  expect(r.map((x) => x.texto).join()).not.toContain("Agotado");
  const atajos = r.map((x) => x.atajo);
  expect(new Set(atajos).size).toBe(atajos.length);
  expect(atajos).toContain("/precios2");
  expect(r.find((x) => x.atajo === "/pandemasamadre")!.texto).toBe("*Pan de masa madre*: Hecho cada mañana.\nPrecio: ₡3 500\n¿Te cuento más o tienes alguna duda?");
});

it("sin precios ni ciudad no inventa nada", () => {
  const r = respuestasWhatsapp({ nombre: "Ana", enlace: "https://wa.me/506" }, { catalogo: [] });
  expect(r.find((x) => x.tipo === "precios")!.texto).not.toMatch(/\d/);
  expect(r.some((x) => x.tipo === "ubicacion" || x.tipo === "producto")).toBe(false);
  expect(r.find((x) => x.tipo === "ausencia")!.texto).not.toContain("wa.me");
});
