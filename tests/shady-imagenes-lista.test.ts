/** «Tus imágenes»: qué trabajos siguen a la vista y qué imágenes se listan. */
import { beforeEach, expect, it, vi } from "vitest";

const e = vi.hoisted(() => ({ filas: [] as unknown[], marcas: new Map<string, string | null>() }));
vi.mock("@/lib/db", () => ({ db: { trabajo: { findMany: async () => e.filas } } }));
vi.mock("@/lib/pertenencia", async (o) => ({ ...(await o<object>()), leerPertenencias: () => e.marcas }));
vi.mock("@/lib/instalar-wan2gp", async (o) => ({ ...(await o<object>()), revisarWan2gp: () => ({ falta: "todo" }) }));
vi.mock("@/servicios/artcraft-motor/medios", async (o) => ({
  ...(await o<object>()),
  leerMedio: async (t: string) => (t === "borrado" ? null : { token: t, clase: t === "video" ? "video" : "image", quitado: t === "quitado", prompt: "del medio", ancho: 8, creado: "2026-12-01" }),
}));
const { listarImagenesShady } = await import("@/servicios/shady/imagenes");

const AHORA = Date.parse("2026-12-10T12:00:00Z");
const hace = (min: number) => new Date(AHORA - min * 60_000);
const fila = (id: string, estado: string, medios: string[] = [], terminado: Date | null = null, herramienta = "shady-imagenes") => ({
  id, estado, etapa: "", progreso: 0, error: null, payload: { herramienta, que: id === "sin-texto" ? "" : `pedido ${id}` }, resultado: { medios }, creado: hace(90), iniciado: null, terminado,
});
beforeEach(() => { e.filas = []; e.marcas = new Map(); });

it("deja a la vista lo que sigue y lo que falló hace poco, y lista sólo imágenes que existen", async () => {
  e.filas = [
    fila("corre", "corriendo"), fila("fallo-reciente", "fallido", [], hace(5)), fila("fallo-viejo", "fallido", [], hace(60)), fila("cancelado", "cancelado", [], hace(1)),
    fila("ajeno", "corriendo", [], null, "otra"), fila("hecho", "hecho", ["a", "borrado", "video", "quitado", "b"]), fila("sin-texto", "hecho", ["c"]),
  ];
  e.marcas = new Map([["trabajo:corre", "n1"], ["trabajo:hecho", "n2"], ["medio:b", null]]);
  const r = await listarImagenesShady(AHORA);
  expect(r.trabajos.map((t) => [t.id, t.negocioId])).toEqual([["corre", "n1"], ["fallo-reciente", null]]);
  expect(r.imagenes.map((i) => [i.token, i.pedido, i.trabajo, i.negocioId])).toEqual([["a", "pedido hecho", "hecho", "n2"], ["b", "pedido hecho", "hecho", null], ["c", "del medio", "sin-texto", null]]);
  expect([r.listo, r.modelos]).toEqual([false, []]);
});

it("corta en 200 imágenes", async () => {
  e.filas = [fila("x", "hecho", Array.from({ length: 150 }, (_, i) => `x${i}`)), fila("y", "hecho", Array.from({ length: 150 }, (_, i) => `y${i}`))];
  const { imagenes } = await listarImagenesShady(AHORA);
  expect([imagenes.length, imagenes.at(-1)!.token]).toEqual([200, "y49"]);
});
