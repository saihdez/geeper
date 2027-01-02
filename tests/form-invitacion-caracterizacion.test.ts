/** Fija lo que pinta FormInvitacion hoy (refactor por complejidad): cada estado armable con props. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeAll, describe, expect, it, vi } from "vitest";

process.env.TZ = "America/Mexico_City";

let perfilMock: unknown = null;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
vi.mock("@/components/use-perfil", () => ({ usePerfil: () => ({ perfil: perfilMock, cargando: false, guardar: async () => perfilMock }) }));

const { FormInvitacion } = await import("@/components/form-invitacion");

const colores = { fondo: "#101010", fondo2: "#202020", tarjeta: "#303030", tinta: "#404040", claro: "#505050", acento: "#606060", sobre: "#707070", sello: "#808080" };
const tema = {
  idea: "bosque encantado", nombre: "Bosque", colores, letras: { titulos: "Great Vibes", texto: "Nunito" }, adorno: "hojas", particulas: "luciernagas",
  fondo: "bruma", textos: {}, mensaje: "Un mensaje del tema", dress: ["#112233"], dressEstilo: "Verde bosque", imagen: "forest",
};
const base = {
  version: 1, slug: "boda-ana", creada: "2026-01-01", actualizada: "2026-01-02", tipo: "boda", nombres: "Ana y Luis", fecha: "2027-05-01", hora: "17:30",
  duracionHoras: 6, zona: "America/Mexico_City", lugar: { nombre: "Jardín", direccion: "Calle 1", mapa: "https://maps.app.goo.gl/x", waze: "https://waze.com/ul/y" },
  whatsapp: "52 55 1234 5678", plantilla: "vino-oro", mensaje: "Hola a todos", musica: { tipo: "enlace" }, musicaEnlace: "https://open.spotify.com/track/1",
  dressCode: { estilo: "Formal", colores: ["#112233", "#445566"], evitar: "blanco" }, confirmarAntes: "2027-04-01", pases: 4, regalos: "Mesa", hashtag: "#AnaYLuis",
  efectoSobre: "petalos",
};
const pintar = (props: Record<string, unknown>) => renderToStaticMarkup(createElement(FormInvitacion, props as never));

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-17T12:00:00Z"));
});

describe("FormInvitacion (caracterización)", () => {
  it("nueva, vacía", () => {
    perfilMock = null;
    const html = pintar({});
    expect(html).toContain("inv-nombres");
    expect(html).toMatchSnapshot();
  });
  it("nueva con «Tu negocio»", () => {
    perfilMock = { nombre: "Mi Negocio", preset: "eventos", enlace: "52 55 9999 8888", redes: [], idioma: "es", colores: { principal: "#ff0000" } };
    expect(pintar({})).toMatchSnapshot();
    perfilMock = null;
  });
  it("desde un formulario de Google", () => {
    expect(pintar({ desde: { formulario: "f1", datos: { tipo: "xv", nombres: "Sofía", fecha: "2027-02-02", lugar: { nombre: "Salón" }, cronograma: [{ hora: "20:00", titulo: "Cena" }] } } })).toMatchSnapshot();
  });
  it("editar con enlace de música, colores y cronograma", () => {
    expect(pintar({ inicial: { ...base, cronograma: [{ hora: "18:00", titulo: "Ceremonia", detalle: "Iglesia", icono: "iglesia" }], formatoHora: "24", colorBoton: "#123456", textoFoto: { titulo: "T", nombres: "N" }, foto: "foto.webp" } })).toMatchSnapshot();
  });
  it("editar con tema propio y mensaje del tema", () => {
    expect(pintar({ inicial: { ...base, plantilla: "tema", tema, efectoSobre: "propio", efectoPropio: { descripcion: "x", movimiento: "cae", figuras: ["efecto-1.webp"] } } })).toMatchSnapshot();
  });
  it("editar con audio propio", () => {
    expect(pintar({ inicial: { ...base, musica: { tipo: "archivo" }, musicaEnlace: undefined } })).toMatchSnapshot();
  });
  it("editar con canción libre y sin música", () => {
    expect(pintar({ inicial: { ...base, musicaLibre: "vals", musica: { tipo: "ninguna" } } })).toMatchSnapshot();
    expect(pintar({ inicial: { ...base, musica: { tipo: "ninguna" }, musicaEnlace: undefined } })).toMatchSnapshot();
  });
  it("tipos de evento distintos", () => {
    for (const tipo of ["xv", "cumpleanos", "negocio"]) expect(pintar({ inicial: { ...base, tipo, dressCode: { colores: [] }, whatsapp: "123" } })).toMatchSnapshot();
  });
});
