/** Las pantallas de videos, modelos 3D y plantillas de campaña, pintadas con datos. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { PlantillasCampana } from "@/components/anuncios/plantillas-campana";
import { infoProducto } from "@/lib/paquetes/catalogo";
import { fichaDeRepo } from "@/lib/productos";
import { ListaProyectos } from "@/components/lista-proyectos";
import { Modelos3d } from "@/components/modelos-3d";

const d = vi.hoisted(() => ({
  sondeo: {} as Record<string, object | undefined>, pedido: null as string | null,
  perfil: null as object | null, negocios: null as object | null, productos: null as object[] | null,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({}), useSearchParams: () => ({ get: (k: string) => (k === "m" ? d.pedido : null) }) }));
vi.mock("@/components/comun", async (original) => ({ ...(await original<typeof import("@/components/comun")>()), useSondeo: (url: string) => ({ datos: d.sondeo[url], error: null, recargar: vi.fn() }) }));
vi.mock("@/components/use-perfil", () => ({ usePerfil: () => ({ perfil: d.perfil, cargando: false, guardar: vi.fn() }) }));
vi.mock("@/components/use-negocios", () => ({ useNegocios: () => ({ lista: d.negocios, error: d.negocios ? null : "sin lista" }) }));
vi.mock("@/components/use-productos", () => ({ useProductos: () => ({ productos: d.productos, error: null }) }));
vi.mock("@/components/tu-semana", () => ({ useSemana: () => ({ listo: true }), TuSemana: () => null }));
vi.mock("@/components/aviso-estudio", () => ({ useEstudio: () => ({ listo: true }), AvisoEstudio: () => null }));
vi.mock("@/components/estudio-comun", async (original) => ({ ...(await original<typeof import("@/components/estudio-comun")>()), useEstudio: () => ({ recargar: vi.fn() }) }));
vi.mock("@/components/visor3d", () => ({ Visor3d: ({ nombre }: { nombre: string }) => `visor:${nombre}` }));

beforeEach(() => Object.assign(d, { sondeo: {}, pedido: null, perfil: null, negocios: null, productos: null }));
const pintar = (c: () => React.ReactNode) => renderToStaticMarkup(createElement(c));
const perfil = { nombre: "Panadería", preset: "generico", enlace: "https://pan.test", redes: [] };

it("Mis videos: avance, corte, último video y papelera", () => {
  const video = (id: string, trabajo: object | null, renders: object[] = []) => ({ id, nombre: `Video ${id}`, formato: "9:16", estado: "borrador", lote: null, renders, trabajos: trabajo ? [trabajo] : [] });
  d.perfil = perfil;
  d.sondeo["/api/proyectos"] = { papelera: [{ id: "x", nombre: "Borrado" }], proyectos: [
    video("a", { estado: "corriendo", etapa: "Uniendo escenas", progreso: 40 }),
    video("b", { estado: "interrumpido", etapa: "", progreso: 0 }),
    video("c", null, [{ estado: "aprobado" }]),
  ] };
  const html = pintar(ListaProyectos);
  expect(html).toMatch(/<details.*Borrado.*Restaurar.*<\/details>.*<ul aria-label=/s);
  expect(html).toContain("Uniendo escenas");
  expect(html.match(/<li /g)).toHaveLength(3);
  // Sólo el que trabaja no se puede eliminar.
  expect(html.match(/disabled=""/g)).toHaveLength(1);
});

it("Mis videos: sin videos ni perfil pide el negocio; con algo en la papelera, no", () => {
  d.sondeo["/api/proyectos"] = { proyectos: [] };
  expect(pintar(ListaProyectos)).not.toContain("mis-videos");
  d.sondeo["/api/proyectos"] = { proyectos: [], papelera: [{ id: "x", nombre: "Borrado" }] };
  expect(pintar(ListaProyectos)).toContain("mis-videos");
});

it("Modelos 3D: muestra el pedido, marca el elegido y avisa si ya no está", () => {
  const modelo = (token: string, mas = {}) => ({ token, nombre: `Modelo ${token}`, motor: "", bytes: 1e6, creado: "2026-12-01T12:00:00Z", miniatura: false, malla: null, ...mas });
  d.sondeo["/api/modelos-3d"] = { modelos: [modelo("a"), modelo("b", { deModelo: "a", miniatura: true })] };
  d.pedido = "b";
  const html = pintar(Modelos3d);
  expect(html).toContain("visor:Modelo b");
  expect(html).toMatch(/title="Modelo a"[^>]*border-borde.*title="Modelo b"[^>]*ring-sky-400/s);
  d.pedido = "borrado";
  const sin = pintar(Modelos3d);
  expect(sin).toContain("visor:Modelo a");
  expect(sin).toMatch(/ya no está/i);
  d.sondeo["/api/modelos-3d"] = { modelos: [modelo("a")] };
  d.pedido = null;
  expect(pintar(Modelos3d)).not.toContain("rejilla-mini");
});

it("Plantillas de campaña: sin repos dice dónde sumarlos; con ellos, dice lo que falta y toma el negocio en uso", () => {
  d.productos = [];
  expect(pintar(PlantillasCampana)).toContain('href="/shady"');
  // Los productos son los repos de la persona, leídos de su README.
  d.productos = [
    infoProducto(fichaDeRepo("agenda", { readme: "# Agenda\n\nReservas en línea.\n\n- Tus clientes reservan solos en línea\n- Recordatorios antes de cada cita\n" })),
    infoProducto(fichaDeRepo("farol", { readme: "# Farol\n\nGestión para pymes.\n\n- Factura desde donde vendes\n- Ventas e inventario juntos\n" })),
  ];
  const html = pintar(PlantillasCampana);
  expect(html).toContain("Agenda");
  expect(html).not.toContain("Booka");
  expect(html).toContain('id="plantilla-falta"');
  expect(html).toMatch(/<button class="boton boton-primario px-4" disabled=""/);
  d.perfil = perfil;
  d.negocios = { activo: "c", negocios: [{ id: "f", nombre: "Farol", enlace: "-" }, { id: "c", nombre: "Ferretería", enlace: "-", clienteDe: "f" }] };
  const cliente = pintar(PlantillasCampana);
  expect(cliente).toMatch(/aria-pressed="true"[^>]*>[^<]*Farol/);
  expect(cliente).toContain('value="Panadería"');
  expect(cliente).toContain('value="https://pan.test"');
});
