import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { PanelRehacer } from "@/components/panel-rehacer";
import { ListaProyectos } from "@/components/lista-proyectos";
import { Biblioteca } from "@/components/biblioteca";
import { VistaPacks } from "@/components/shady-packs";

const estado = vi.hoisted(() => ({ abrir: false, categoria: "" }));
vi.mock("@/components/use-negocios", () => ({ useNegocios: () => ({ lista: { activo: "uno", negocios: [{ id: "uno", nombre: "Uno" }] }, error: null }) }));
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return { ...react, useState(inicial: unknown) {
    if (estado.abrir && inicial === false) {
      estado.abrir = false;
      return react.useState(true);
    }
    return react.useState(inicial);
  } };
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({}),
  useSearchParams: () => new URLSearchParams(estado.categoria),
}));
vi.mock("@/components/aviso-estudio", () => ({ useEstudio: () => ({ listo: true }), AvisoEstudio: () => null }));
vi.mock("@/components/tu-semana", () => ({ useSemana: () => ({ listo: true }), TuSemana: () => null }));
vi.mock("@/components/use-perfil", () => ({ usePerfil: () => ({ cargando: false }) }));
vi.mock("@/components/comun", async (original) => ({
  ...(await original<typeof import("@/components/comun")>()),
  useSondeo: (url: string) => ({
    datos: {
      "/api/proyectos/p/rehacer?escena=a": { trabajos: [], wan2gp: { listo: true } },
      "/api/proyectos": { proyectos: [{
        id: "p", nombre: "Demo", estado: "generando", formato: "9:16", renders: [],
        trabajos: [{ estado: "corriendo", etapa: "Dibujando", progreso: 30 }],
      }] },
      "/api/biblioteca/todo": { categorias: [{ id: "videos", crear: { ruta: "/nuevo" } }], elementos: [], fallaron: [] },
    }[url],
  }),
}));

it("ofrece cuatro modos al abrir Rehacer", () => {
  estado.abrir = true;
  const html = renderToStaticMarkup(createElement(PanelRehacer, { proyectoId: "p", escena: "a", numero: 1, ocupado: false, miniatura: "/a" }));
  expect(html).toContain("¿Qué quieres cambiar?");
  expect(html.match(/aria-pressed="false"/g)).toHaveLength(4);
});

it("muestra el progreso y deshabilita eliminar durante el trabajo", () => {
  const html = renderToStaticMarkup(createElement(ListaProyectos));
  expect(html).toContain("Dibujando");
  expect(html).toContain("Vertical (TikTok, Reels, Shorts)");
  expect(html).toMatch(/<button[^>]*disabled[^>]*Demo/);
});

it("distingue la búsqueda general de una categoría sin videos", () => {
  const menu = renderToStaticMarkup(createElement(Biblioteca));
  expect(menu).toContain("Buscar en toda la biblioteca");
  expect(menu).toContain("Videos");
  estado.categoria = "c=videos";
  const videos = renderToStaticMarkup(createElement(Biblioteca));
  expect(videos).toContain("Nuevo video");
  expect(videos).not.toContain("Buscar en toda la biblioteca");
});

it("permite buscar packs mientras carga la lista de instalados", () => {
  const html = renderToStaticMarkup(createElement(VistaPacks));
  expect(html).toContain("Packs recomendados");
  expect(html).toContain("Buscar en todos los packs");
  expect(html).toContain('role="status"');
});
