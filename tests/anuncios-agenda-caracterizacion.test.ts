/** Fija lo que pinta el calendario de Anuncios (Calendario y Detalle) para poder partirlo en piezas sin cambiarlo. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Agenda, ItemAgenda } from "@/lib/anuncios/agenda";

// Las horas se pintan en la zona de quien mira: se fija para que GitHub (UTC) vea lo mismo que la PC.
process.env.TZ = "America/Costa_Rica";

const estado = vi.hoisted(() => ({ q: "", datos: null as unknown, error: null as string | null, negocios: null as unknown }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(estado.q),
  useRouter: () => ({ replace: () => {}, push: () => {} }),
  usePathname: () => "/anuncios/calendario",
}));
vi.mock("@/components/comun", async (original) => ({
  ...(await original<typeof import("@/components/comun")>()),
  useSondeo: () => ({ datos: estado.datos, error: estado.error, recargar: async () => {} }),
}));
vi.mock("@/components/anuncios/elegir-negocio", () => ({ useNegociosMarketing: () => ({ datos: estado.negocios }) }));
// Los productos son los repos de la persona: aquí, tres con nombre.
vi.mock("@/components/use-productos", () => ({
  useProductos: () => ({ productos: [{ id: "booka", nombre: "Booka" }, { id: "delfin", nombre: "Delfín" }, { id: "farol", nombre: "Farol" }], error: null }),
}));

import { Calendario, Detalle } from "@/components/anuncios/agenda";

const plan = (id: string, dia: string, extra: Partial<ItemAgenda> = {}): ItemAgenda =>
  ({ tipo: "plan", id: `plan:c1:${id}`, titulo: `Idea ${id}`, red: "instagram", producto: "booka", negocio: "n1", campanaId: "c1", proyectoId: null, entradaId: id, ubicacion: "instagram-reels", seccion: "clips", dia, hora: "10:00", hecho: false, ...extra }) as ItemAgenda;
const pub = (id: string, extra: Partial<ItemAgenda> = {}): ItemAgenda =>
  ({ tipo: "publicacion", id: `pub:${id}`, titulo: `Video ${id}`, red: "tiktok", producto: "farol", negocio: null, campanaId: "c1", proyectoId: "p1", estado: "publicada", cuenta: "@yo", momento: "2026-12-17T15:00:00.000Z", url: "https://x.com/a", ...extra }) as ItemAgenda;

const datos: Agenda = {
  items: [
    plan("a", "2026-12-17"), plan("b", "2026-12-17", { hecho: true }), plan("c", "2026-12-17"), plan("d", "2026-12-17"), plan("e", "2026-12-17"),
    plan("f", "2026-12-20", { red: "youtube", producto: "delfin" }),
    pub("1"), pub("2", { estado: "pendiente", momento: null, titulo: "" }), pub("3", { estado: "fallida", momento: "2026-12-18T15:00:00.000Z" }),
    pub("4", { estado: "cancelada", momento: "2026-12-19T15:00:00.000Z" }), pub("5", { estado: "pendiente", momento: "2026-12-21T15:00:00.000Z" }),
  ],
  campanas: [{ id: "c1", nombre: "Lanzamiento", producto: "booka", negocio: "n1" }, { id: "c2", nombre: "", producto: null, negocio: null }],
};

const pintar = (q = "", d: unknown = datos, error: string | null = null, negocios: unknown = null) => {
  Object.assign(estado, { q, datos: d, error, negocios });
  return renderToStaticMarkup(createElement(Calendario, { hoy: "2026-12-17" }));
};

describe("Calendario (caracterización)", () => {
  beforeEach(() => Object.assign(estado, { q: "", datos: null, error: null, negocios: null }));
  it("mes con datos", () => expect(pintar()).toMatchSnapshot());
  it("semana con datos", () => expect(pintar("vista=semana&fecha=2026-12-17")).toMatchSnapshot());
  it("con filtros y varios negocios", () =>
    expect(pintar("producto=booka&red=instagram&campana=c1&negocio=n1", datos, null, { negocios: [{ negocio: { id: "n1", nombre: "Uno" } }, { negocio: { id: "n2", nombre: "Dos" } }] })).toMatchSnapshot());
  it("filtro sin producto", () => expect(pintar("producto=ninguno")).toMatchSnapshot());
  it("sin nada planeado", () => expect(pintar("", { items: [], campanas: [] })).toMatchSnapshot());
  it("todo filtrado, con error y cargando", () => {
    expect(pintar("red=facebook")).toMatchSnapshot();
    expect(pintar("", null, "falló")).toMatchSnapshot();
  });
  it("con elementos sin fecha", () => expect(pintar("", { items: [pub("2", { estado: "pendiente", momento: null }), plan("a", "2026-12-17")], campanas: [] })).toMatchSnapshot());
});

describe("Detalle (caracterización)", () => {
  const det = (item: ItemAgenda | null, campana: string | null = null) => renderToStaticMarkup(createElement(Detalle, { item, campana, cerrar: () => {}, recargar: async () => {} }));
  it("cerrado", () => expect(det(null)).toMatchSnapshot());
  it("plan sin video, con y sin campaña", () => {
    expect(det(plan("a", "2026-12-17"), "Lanzamiento")).toMatchSnapshot();
    expect(det(plan("a", "2026-12-17", { hecho: true, proyectoId: "p9", seccion: null, titulo: "" }), "")).toMatchSnapshot();
  });
  it("publicaciones en cada estado", () => {
    expect(det(pub("1"))).toMatchSnapshot();
    expect(det(pub("2", { estado: "pendiente", momento: null, url: null, cuenta: "" }))).toMatchSnapshot();
    expect(det(pub("5", { estado: "pendiente", producto: null }))).toMatchSnapshot();
    expect(det(pub("3", { estado: "fallida" }), "X")).toMatchSnapshot();
  });
});
