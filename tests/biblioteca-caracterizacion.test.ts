/** Fija lo que pinta «Biblioteca» en cada estado y lo que hace cada botón (refactor de Biblioteca). */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Biblioteca } from "@/components/biblioteca";
import type { ElementoBiblioteca } from "@/servicios/biblioteca";
import { pintados, pulsar } from "./ayudas/elementos";

const e = vi.hoisted(() => ({
  params: "", nombreCarpeta: undefined as string | undefined, busqueda: "", fallo: null as string | null,
  todo: null as unknown, error: null as string | null, carpetas: null as unknown,
  negocios: null as unknown,
  marcados: [] as string[], listas: 0,
  push: vi.fn(), postJson: vi.fn(), recargar: vi.fn(async () => {}),
}));
vi.mock("react/jsx-runtime", async (original) => (await import("./ayudas/elementos")).anotarJsx(await original<object>()));
vi.mock("react/jsx-dev-runtime", async (original) => (await import("./ayudas/elementos")).anotarJsx(await original<object>()));
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  // La primera lista vacía que se guarda al pintar es la de videos marcados.
  const primeraLista = () => e.listas++ === 0;
  return { ...react, useState: (inicial: unknown) => react.useState(inicial === undefined ? e.nombreCarpeta : inicial === "" ? e.busqueda : inicial === null ? e.fallo : Array.isArray(inicial) && primeraLista() ? e.marcados : inicial) };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: e.push }), useSearchParams: () => new URLSearchParams(e.params) }));
vi.mock("@/components/use-negocios", () => ({ useNegocios: () => ({ lista: e.negocios, error: null }) }));
vi.mock("@/components/comun", async (original) => ({
  ...(await original<typeof import("@/components/comun")>()),
  postJson: e.postJson,
  useSondeo: (url: string) => (url === "/api/biblioteca/todo" ? { datos: e.todo, error: e.error, recargar: e.recargar } : { datos: e.carpetas, recargar: e.recargar }),
}));

const elemento = (clave: string, categoria: string, titulo: string, dia: number, mas: Partial<ElementoBiblioteca> = {}) =>
  ({ clave, categoria, titulo, fecha: `2024-03-${String(dia).padStart(2, "0")}T12:00:00.000Z`, miniatura: null, abrir: `/ver/${clave}`, ...mas }) as ElementoBiblioteca;
const categoria = (id: string) => ({ id, titulo: id, crear: { texto: "x", ruta: `/crear/${id}` } });
const ELEMENTOS = [
  elemento("video:1", "videos", "Canción de otoño", 2, { miniatura: "/v1.png", detalle: "3 momentos" }),
  elemento("video:2", "videos", "Receta", 9),
  elemento("medio:a", "imagenes", "Árbol", 5, { miniatura: "/a.png", abrir: "/api/biblioteca/a" }),
  elemento("medio:b", "audio", "Tema", 6, { reproducir: { tipo: "audio", url: "/b.mp3" } }),
  elemento("medio:c", "imagenes", "Playa", 7, { miniatura: "/c.png" }),
];
const datos = (elementos = ELEMENTOS, fallaron: string[] = []) => ({ categorias: ["videos", "imagenes", "audio", "webs"].map(categoria), elementos, fallaron });
const CARPETAS = { carpetas: [{ token: "f1", nombre: "Verano", medios: ["a", "ya-no-esta"] }, { token: "f2", nombre: "Vacía", medios: [] }] };

const pintar = (cambios: Partial<typeof e> = {}) => {
  Object.assign(e, cambios);
  pintados.length = 0;
  e.listas = 0;
  return renderToStaticMarkup(createElement(Biblioteca));
};

beforeEach(() => {
  Object.assign(e, { params: "", nombreCarpeta: undefined, busqueda: "", marcados: [], fallo: null, todo: datos(), error: null, carpetas: CARPETAS, negocios: { activo: "uno", negocios: [{ id: "uno", nombre: "Uno" }] } });
  vi.clearAllMocks();
  e.postJson.mockResolvedValue({ carpetas: [] });
});
afterEach(() => vi.unstubAllGlobals());

describe("Biblioteca: la marca en uso", () => {
  const negocios = { activo: "farol", negocios: [{ id: "casa", nombre: "Casa" }, { id: "farol", nombre: "Farol", empresa: "casa" }, { id: "cafe", nombre: "Café", clienteDe: "farol" }] };
  const todo = datos([
    elemento("videos:1", "videos", "Del producto", 1, { negocioId: "farol" }), elemento("videos:2", "videos", "Del cliente", 1, { negocioId: "cafe" }),
    elemento("videos:3", "videos", "De la empresa", 1, { negocioId: "casa" }), elemento("videos:4", "videos", "De nadie", 1),
  ]);
  const titulos = (html: string) => ["Del producto", "Del cliente", "De la empresa", "De nadie"].filter((x) => html.includes(x));

  it("sólo muestra lo suyo; la empresa, también lo de sus productos, y nunca lo de los clientes", () => {
    expect(titulos(pintar({ negocios, todo, params: "c=videos" }))).toEqual(["Del producto"]);
    expect(titulos(pintar({ negocios: { ...negocios, activo: "casa" } }))).toEqual(["Del producto", "De la empresa"]);
    expect(titulos(pintar({ negocios: { ...negocios, activo: "cafe" } }))).toEqual(["Del cliente"]);
  });
  it("mientras no se sabe la marca no enseña lo de otra", () => {
    expect(titulos(pintar({ negocios: null, todo, params: "c=videos" }))).toEqual([]);
  });
});

describe("Biblioteca: lo que pinta", () => {
  const muchos = Array.from({ length: 65 }, (_, i) => elemento(`video:${i}`, "videos", `Video ${i}`, 1));
  const casos: [string, Partial<typeof e>][] = [
    ["cargando el menú", { todo: null, carpetas: null }],
    ["cargando una categoría", { todo: null, params: "c=videos" }],
    ["no se pudo leer", { todo: null, error: "sin red" }],
    ["menú", {}],
    ["menú sin carpetas y con una parte sin leer", { carpetas: { carpetas: [] }, todo: datos(ELEMENTOS, ["webs"]) }],
    ["menú buscando sin acentos", { busqueda: " arbol " }],
    ["menú buscando en el detalle", { busqueda: "momentos" }],
    ["menú buscando algo que no hay", { busqueda: "zzz" }],
    ["categoría con cosas", { params: "c=videos" }],
    ["categoría con carpetas para mover", { params: "c=imagenes" }],
    ["categoría buscando", { params: "c=videos", busqueda: "receta" }],
    ["categoría buscando algo que no hay", { params: "c=videos", busqueda: "zzz" }],
    ["categoría vacía", { params: "c=webs" }],
    ["categoría desconocida", { params: "c=otra" }],
    ["carpeta", { params: "carpeta=f1" }],
    ["carpeta buscando", { params: "carpeta=f1", busqueda: "playa" }],
    ["carpeta vacía", { params: "carpeta=f2" }],
    ["carpeta que ya no existe", { params: "carpeta=nada" }],
    ["sin carpeta", { params: "carpeta=ninguna" }],
    ["carpeta dentro de una categoría", { params: "c=videos&carpeta=f1" }],
    ["falló al organizar", { fallo: "No se pudo" }],
  ];
  it.each(casos)("%s", (_, cambios) => {
    expect(pintar(cambios)).toMatchSnapshot();
  });
  it("lo que no cabe va en páginas", () => {
    const html = pintar({ params: "c=videos", todo: datos(muchos) });
    expect(html.match(/href="\/ver\//g)).toHaveLength(10);
    expect(html).toContain("<nav");
  });
});

describe("Biblioteca: lo que hace", () => {
  const espera = () => new Promise((r) => setTimeout(r, 0));

  it("las categorías y las carpetas viven en la dirección", () => {
    pintar();
    pulsar("Música y voz");
    pulsar("Verano");
    pulsar("Sin carpeta");
    pintar({ params: "c=videos" });
    pulsar("‹");
    pintar({ params: "carpeta=f1" });
    pulsar("‹");
    expect(e.push.mock.calls).toEqual([
      ["/biblioteca?c=audio", { scroll: false }], ["/biblioteca?carpeta=f1", { scroll: false }], ["/biblioteca?carpeta=ninguna", { scroll: false }],
      ["/biblioteca", { scroll: false }], ["/biblioteca", { scroll: false }],
    ]);
  });

  it("crear y renombrar piden el nombre; vacío o cancelado no hace nada", async () => {
    vi.stubGlobal("requestAnimationFrame", vi.fn());
    async function enviar(nombreCarpeta: string) {
      pintar({ nombreCarpeta });
      const form = pintados.find(p => p.tipo === "form")!;
      await (form.props.onSubmit as (e: { preventDefault: () => void }) => Promise<void>)({ preventDefault: vi.fn() });
    }
    pintar();
    pulsar("+ ");
    await enviar("  Nueva  ");
    await enviar("  ");
    pintar({ params: "carpeta=f1", nombreCarpeta: undefined });
    pulsar("Cambiar el nombre");
    await enviar("Verano");
    await enviar("Otoño");
    pintar({ nombreCarpeta: "Cancelada" });
    pulsar("Cancelar");
    expect(e.postJson.mock.calls).toEqual([
      ["/api/biblioteca/carpetas", { accion: "crear", nombre: "Nueva" }],
      ["/api/biblioteca/carpetas", { accion: "renombrar", carpeta: "f1", nombre: "Otoño" }],
    ]);
    expect(e.recargar).toHaveBeenCalledTimes(2);
  });

  it("borrar pide confirmar y vuelve al menú sólo si salió bien", async () => {
    const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
    vi.stubGlobal("window", { confirm });
    pintar({ params: "carpeta=f1" });
    pulsar("Borrar");
    await espera();
    expect(e.postJson).not.toHaveBeenCalled();
    e.postJson.mockRejectedValueOnce(new Error("sin red"));
    pulsar("Borrar");
    await espera();
    expect(e.push).not.toHaveBeenCalled();
    pulsar("Borrar");
    await espera();
    expect(e.postJson).toHaveBeenLastCalledWith("/api/biblioteca/carpetas", { accion: "borrar", carpeta: "f1" });
    expect(e.push).toHaveBeenCalledWith("/biblioteca", { scroll: false });
  });

  it("elimina lo marcado, de cualquier tipo: sigue si uno falla y nada sin confirmar", async () => {
    const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValue(true);
    vi.stubGlobal("window", { confirm });
    e.postJson.mockRejectedValueOnce(new Error("ocupado")).mockResolvedValue({});
    const todo = datos([elemento("videos:p1", "videos", "Uno", 1), elemento("medio:m1", "videos", "Dos", 2), elemento("medio:a", "imagenes", "Foto", 3)]);
    pintar({ params: "c=videos", todo, marcados: ["videos:p1", "medio:m1", "medio:a"] });
    expect(pintados.filter((p) => p.props.type === "checkbox").map((p) => p.props.checked)).toEqual([true, true]);
    pulsar("Eliminar (2)");
    await espera();
    expect(e.postJson).not.toHaveBeenCalled();
    pulsar("Eliminar (2)");
    await espera();
    expect(e.postJson.mock.calls).toEqual(["videos:p1", "medio:m1"].map((clave) => ["/api/biblioteca/papelera", { accion: "eliminar", clave }]));
    expect(e.recargar).toHaveBeenCalledTimes(1);
  });

  it("mover a una carpeta o sacarlo de ella", async () => {
    pintar({ params: "c=imagenes" });
    const [arbol] = pintados.filter((p) => p.tipo === "select");
    expect(arbol!.props.value).toBe("f1");
    const cambiar = arbol!.props.onChange as (x: unknown) => void;
    cambiar({ target: { value: "f2" } });
    cambiar({ target: { value: "" } });
    await espera();
    expect(e.postJson.mock.calls.map((c) => c[1])).toEqual([
      { accion: "mover", medio: "a", carpeta: "f2" }, { accion: "mover", medio: "a", carpeta: null },
    ]);
  });
});
