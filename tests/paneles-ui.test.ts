import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { PanelPublicar } from "@/components/panel-publicar";
import { PanelMusica } from "@/components/panel-musica";
import { PanelPortada } from "@/components/panel-portada";
import { PanelCuentas } from "@/components/cuentas-ia";
import { TarjetaPlan } from "@/components/plan-asistente";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
const datos = vi.hoisted(() => ({ cuentas: null as object | null, plan: null as object | null }));
vi.mock("react", async (original) => {
  const react = await original<typeof import("react")>();
  return {
    ...react,
    useState(inicial: unknown) {
      const valor = datos.cuentas ?? inicial;
      datos.cuentas = null;
      return react.useState(valor);
    },
    useSyncExternalStore: (suscribir: unknown, leer: unknown, servidor: () => unknown) => datos.plan ?? servidor(),
  };
});
vi.mock("@/components/comun", async (original) => ({
  ...(await original<typeof import("@/components/comun")>()),
  useSondeo: (url: string) => ({
    datos: {
      "/api/cuentas": {
        vpn: { ok: true }, negocioActivo: "a", negocios: [{ id: "a", nombre: "Tienda" }],
        redes: [{ id: "youtube", formatos: ["9:16"], nombre: "YouTube" }],
        cuentas: ["b", "a"].map(id => ({ id, usuario: "canal-" + id, red: "youtube", estado: "conectada", negocios: [id] })),
      },
      "/api/proyectos/p/musica-libre": {
        listo: true, animos: { upbeat: "Alegre" },
        canciones: [{ id: "c", nombre: "Aurora", animo: "upbeat", segundos: 24, muestra: "/muestra.mp3" }],
      },
      "/api/proyectos/p/portada": { escenas: [], opciones: [], estilos: [], herramienta: true },
    }[url],
  }),
}));

it("prioriza las cuentas del negocio del video", () => {
  const html = renderToStaticMarkup(createElement(PanelPublicar, {
    proyectoId: "p", render: { id: "r", perfil: "9:16", informeQc: null },
    nombre: "Video", tema: "Tema", publicaciones: [], alCambiar: vi.fn(),
  }));
  expect(html).toMatch(/canal-a.*<details.*canal-b/s);
});

it("ofrece conectar el servicio instalado sin sesión", () => {
  const servicio = { instalado: true, sesion: false, cuentas: [] };
  datos.cuentas = { claude: servicio, chatgpt: servicio };
  const html = renderToStaticMarkup(createElement(PanelCuentas, { conUso: false }));
  expect(html).toContain("servicio-claude");
  expect(html).toContain(">Conectar<");
});

it("con varias cuentas empieza en «Todas»; con una sola muestra esa cuenta", () => {
  const cuenta = (id: string, mas = {}) => ({ id, nombre: `Cuenta ${id}`, terminal: false, sesion: true, correo: null, ...mas });
  const pintar = (cuentas: object[]) => {
    const servicio = { instalado: true, sesion: true, cuentas, usar: "a", saltar: true, sinTerminal: false };
    datos.cuentas = { claude: servicio, chatgpt: servicio };
    return renderToStaticMarkup(createElement(PanelCuentas, { conUso: false }));
  };
  const varias = pintar([cuenta("a"), cuenta("b", { sesion: false })]);
  expect(varias).toMatch(/aria-selected="true"[^>]*><span class="truncate">Todas/);
  expect(varias).toMatch(/bg-verde"><\/span><span class="truncate">Cuenta a/);
  expect(varias).toMatch(/bg-naranja"><\/span><span class="truncate">Cuenta b/);
  expect(varias).toContain('type="checkbox"');
  expect(varias).not.toContain(">Desconectar<");
  const una = pintar([cuenta("a")]);
  expect(una).toContain("Cuenta a");
  expect(una).toContain(">Desconectar<");
  expect(una).not.toContain('type="checkbox"');
});

it("propone el nombre del video aunque falten las imágenes", () => {
  const html = renderToStaticMarkup(createElement(PanelPortada, { proyectoId: "p", nombre: "Mi video", version: 1, vertical: true }));
  expect(html).toContain("Las imágenes aparecen cuando el video termine de prepararse");
  expect(html).toContain('value="Mi video"');
});

it("pide completar los campos obligatorios del plan", () => {
  datos.plan = { id: "p", estado: "propuesto", pasos: [{
    resumen: "Preparar video", datos: {}, faltan: ["tema"], campos: [{ clave: "tema", etiqueta: "Tema", tipo: "largo" }],
  }] };
  try {
    const html = renderToStaticMarkup(createElement(TarjetaPlan, { id: "p", proyectoAbierto: null }));
    expect(html).toContain("Preparar video");
    expect(html).toContain("Tema *");
    expect(html).toContain("Completa lo marcado");
  } finally {
    datos.plan = null;
  }
});

it("muestra el nombre y la duración de cada canción sin repetir el nombre", () => {
  const html = renderToStaticMarkup(createElement(PanelMusica, { proyectoId: "p", ocupado: false, alCambiar: vi.fn() }));
  expect(html.replace(/<[^>]+>/g, "")).toContain("Aurora · 24 s, se repite");
});
