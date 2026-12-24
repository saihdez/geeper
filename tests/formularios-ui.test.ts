import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { PaginaAvatares } from "@/components/avatares";
import { FormNuevo } from "@/components/form-nuevo";
import { EdicionPorTexto } from "@/components/edicion-avanzada";
import { CrearAudio } from "@/components/crear-audio";

const biblioteca = vi.hoisted(() => ({ avatares: [] as object[] }));
vi.mock("@/components/use-negocios", () => ({ useNegocios: () => ({ lista: { activo: "uno", negocios: [{ id: "uno", nombre: "Uno" }] }, error: null }) }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({}),
  useSearchParams: () => new URLSearchParams({ tema: "Café" }),
}));
vi.mock("@/components/comun", async (original) => ({
  ...(await original<typeof import("@/components/comun")>()),
  useSondeo: (url: string) => ({
    datos: {
      "/api/avatares": { avatares: biblioteca.avatares, trabajos: [], wan2gp: { listo: true }, estilos: [], fondos: [], luces: [], looks: [] },
      "/api/audio": { voces: [], trabajos: [], audios: [], musica: { lista: true, modeloBajado: true } },
    }[url],
  }),
}));

it("abre la creación por descripción si aún no hay avatares", () => {
  vi.stubGlobal("window", { location: { search: "", hash: "" } });
  try {
    const html = renderToStaticMarkup(createElement(PaginaAvatares));
    expect(html).toContain("Describirlo con palabras");
    expect(html).toContain("Desde una foto");
    expect(html).toContain("¿Cómo es?");
  } finally {
    vi.unstubAllGlobals();
  }
});

it("carga el tema del enlace y ofrece formato y plantilla", () => {
  const html = renderToStaticMarkup(createElement(FormNuevo));
  expect(html).toContain("Café</textarea>");
  expect(html).toContain("9:16");
  expect(html).toContain("plantilla");
});

it("muestra la corrección de una palabra y conserva el resto", () => {
  const html = renderToStaticMarkup(createElement(EdicionPorTexto, {
    escena: "a", audio: "/voz", duracion: 2, duracionOriginal: 2, ocupado: false, editar: vi.fn(), vozReal: true,
    palabras: ["ola", "mundo"].map((texto, i) => ({ texto, inicio: i, fin: i + 1, confianza: null, dudosa: i === 0, recorte: null })),
    correcciones: [{ desde: 0, hasta: 1, texto: "Hola" }],
  }));
  expect(html).toContain(">Hola<");
  expect(html).toContain(">mundo<");
  expect(html).not.toContain(">ola<");
});

it("inicia el audio en música y avisa del uso de la tarjeta", () => {
  const html = renderToStaticMarkup(createElement(CrearAudio));
  expect(html).toContain("La música usa la tarjeta de video");
  expect(html).toContain("disabled");
});

it("con avatares guardados muestra su tarjeta sin abrir el asistente", () => {
  biblioteca.avatares = [{ id: "uno", nombre: "Ada", retrato: "/ada.png", estiloNombre: "Realista", versiones: [] }];
  vi.stubGlobal("window", { location: { search: "", hash: "" } });
  try {
    const html = renderToStaticMarkup(createElement(PaginaAvatares));
    expect(html).toContain('id="avatar-uno"');
    expect(html).toContain(">Ada</h3>");
    expect(html).not.toContain("Describirlo con palabras");
  } finally {
    biblioteca.avatares = [];
    vi.unstubAllGlobals();
  }
});
