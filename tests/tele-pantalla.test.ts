/** La fila de la tele en Configuración, según lo que dice /api/tele. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it, vi } from "vitest";
import es from "@/i18n/mensajes-es";
import type { EstadoTele } from "@/lib/tele";

const datos = vi.hoisted(() => ({ actual: null as unknown }));
vi.mock("@/components/islote", () => ({ useEnEstaPc: () => true }));
vi.mock("@/components/comun", async (o) => ({ ...(await o<object>()), useSondeo: () => ({ datos: datos.actual, recargar: async () => {} }) }));
const { FilaTele } = await import("@/components/ver-tv");

function pintar(estado: EstadoTele) {
  datos.actual = estado;
  return renderToStaticMarkup(createElement(NextIntlClientProvider, { locale: "es", messages: es as never, timeZone: "UTC" } as never, createElement(FilaTele)));
}
const propia = (x: Partial<EstadoTele>): EstadoTele => ({ instalada: true, encendida: false, url: "/tv/tele", instalacion: { fase: "inactiva", progreso: 1 }, ...x });

describe("la fila de la tele", () => {
  it("donde no hay tele ni se puede instalar, no sale", () => {
    expect(pintar({ instalada: false, encendida: false, url: "", instalacion: null })).toBe("");
  });

  it("sin instalar: el botón, lo que ocupa y las condiciones de Google", () => {
    const h = pintar(propia({ instalada: false }));
    expect(h).toContain(">Instalar</button>");
    expect(h).toContain("20 GB libres");
    expect(h).toContain("https://developer.android.com/studio/terms");
    expect(h).not.toContain('role="switch"');
  });

  it("mientras baja muestra cuánto va y no deja pulsar otra vez", () => {
    expect(pintar(propia({ instalada: false, instalacion: { fase: "descargando", progreso: 0.429 } }))).toMatch(/<button[^>]* disabled=""[^>]*>Descargando… 42%/);
  });

  it("si falló dice por qué y deja reintentar", () => {
    const h = pintar(propia({ instalada: false, instalacion: { fase: "error", progreso: 0, motivo: "espacio" } }));
    expect(h).toContain("No hay espacio");
    expect(h).toContain(">Instalar</button>");
  });

  it("se desinstala sólo apagada; encendida, «Ver TV» la abre en el navegador", () => {
    const apagada = pintar(propia({}));
    expect(apagada).toContain(">Desinstalar</button>");
    // Un solo botón para verla, también apagada: la página la enciende.
    expect(apagada).toContain(">Ver TV</a>");
    const encendida = pintar(propia({ encendida: true }));
    expect(encendida).not.toContain("Desinstalar");
    expect(encendida).toMatch(/<a[^>]* href="\/tv\/tele" target="geeper-tv">Ver TV<\/a>/);
    expect(encendida).toContain('aria-checked="true"');
  });

  it("con el comando de Linux sigue igual: «Ver TV» en su pestaña y nada de instalar", () => {
    const h = pintar({ instalada: true, encendida: true, url: "http://localhost:8010/tele.html#completa", instalacion: null });
    expect(h).toContain("Ver TV");
    expect(h).toContain("Tele en el navegador");
    expect(h).not.toContain("Desinstalar");
  });
});
