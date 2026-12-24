import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FormInvitacion } from "@/components/form-invitacion";
import { Invitacion } from "@/lib/invitaciones/esquema";
import { temaPorPalabras } from "@/lib/invitaciones/tema";

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/components/selector-modelo", () => ({ SelectorModelo: () => null }));

const base = Invitacion.parse({
  tipo: "boda", nombres: "Ana y Luis", fecha: "2030-05-20", hora: "16:00", zona: "America/Costa_Rica",
  lugar: { nombre: "Jardín" }, whatsapp: "12345678", version: 1, slug: "boda-prueba-abc123",
  creada: "x", actualizada: "x", plantilla: "vino-oro", musica: { tipo: "ninguna" },
});
function pintar(props: Parameters<typeof FormInvitacion>[0]) {
  const html = renderToStaticMarkup(createElement(FormInvitacion, props));
  expect(html).toMatchSnapshot();
  return html;
}

describe("Formulario de invitación", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("completa un borrador parcial con la hora y música por defecto y pide lo que falta", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-15T10:00Z"));
    const html = pintar({ desde: { formulario: "prueba", datos: { nombres: "Ana", zona: base.zona } } });
    expect(html).toContain('min="2026-12-15"');
    expect(html).toContain('value="18:00"');
    expect(html).toContain('value="Ana"');
    expect(html).toContain("/api/audio-libre/");
    // Por secciones: se abre la primera donde falta algo y las demás quedan a un toque.
    expect(html).toMatch(/id="inv-tab-evento"[^>]*aria-selected="true"/);
    expect(html.match(/aria-label="Falta un dato"/g)).toHaveLength(3);
    expect(html.match(/role="tabpanel"[^>]*class="hidden"/g)).toHaveLength(5);
  });

  it("si al cliente sólo le faltó el WhatsApp, se abre en Confirmación y lo dice", () => {
    const html = renderToStaticMarkup(createElement(FormInvitacion, { desde: { formulario: "prueba", datos: { nombres: "Ana", fecha: "2030-05-20", zona: base.zona, lugar: { nombre: "Jardín" } } } }));
    expect(html).toMatch(/id="inv-tab-confirmar"[^>]*aria-selected="true"/);
    expect(html).toContain('aria-describedby="inv-falta"');
  });

  it("al completar un formulario de Google conserva su título y su canción", () => {
    const musicaEnlace = "https://youtu.be/abcdefghijk";
    const html = renderToStaticMarkup(createElement(FormInvitacion, { desde: { formulario: "prueba", datos: { zona: base.zona, titulo: "Nos casamos", musicaEnlace } } }));
    expect(html).toContain('value="Nos casamos"');
    expect(html).toContain(musicaEnlace);
  });

  it("al editar muestra el tema, la foto, el audio propio y las preferencias guardadas", () => {
    const tema = temaPorPalabras("Bosque", "boda");
    const html = pintar({ inicial: {
      ...base, tema, plantilla: "tema", foto: "foto.webp", textoFoto: { titulo: "Nuestra boda", nombres: undefined, fecha: undefined },
      musica: { tipo: "archivo", archivo: "musica.mp3" }, colorBoton: "#234567",
      dressCode: { estilo: "Formal", colores: ["#abcdef"], evitar: "rojo" },
    } });
    expect(html).toContain(tema.nombre);
    expect(html).toContain('value="Nuestra boda"');
    expect(html).toContain('value="#234567"');
    expect(html).toContain('value="#abcdef"');
    expect(html).toContain('accept="audio/*"');
    expect(html).not.toContain('aria-describedby="inv-falta"');
  });

  it("distingue el enlace de una invitación sin música", () => {
    const musicaEnlace = "https://youtu.be/abcdefghijk";
    const html = pintar({ inicial: { ...base, musicaEnlace, musica: { tipo: "youtube", id: "abcdefghijk" } } });
    expect(html).toContain(musicaEnlace);
    const sinMusica = pintar({ inicial: base });
    expect(sinMusica).not.toContain("/api/audio-libre/");
    expect(sinMusica).not.toContain("https://open.spotify");
    expect(sinMusica).not.toContain('accept="audio/*"');
  });
});
