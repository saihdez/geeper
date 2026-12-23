/** Panel de la izquierda: todas las secciones a un clic, con icono, y se puede cerrar (sólo iconos). */
import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

let ruta = "/";
vi.mock("next/navigation", () => ({ usePathname: () => ruta }));
vi.mock("@/components/paleta", () => ({ Paleta: () => null }));
vi.mock("@/components/motor", () => ({ AvisoMotor: () => null }));

const { Barra } = await import("@/components/barra");
const { RUTAS_CON_ICONO } = await import("@/components/iconos-secciones");
const { DESTINOS } = await import("@/lib/destinos");
const { CLAVE_PANEL, SCRIPT_PANEL } = await import("@/lib/panel");
const { default: es } = await import("../mensajes/es.json");
const nombre = (d: { id: keyof typeof es.destinos }) => es.destinos[d.id].titulo;

const pintar = (r: string) => {
  ruta = r;
  return renderToStaticMarkup(createElement(Barra));
};
const secciones = (html: string) => /<nav[^>]*aria-label="Secciones"[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? "";

describe("panel de la izquierda", () => {
  it("a la vista están Inicio y todos los grupos, también el de lo técnico; ya no hay interruptor de modo", () => {
    const nav = secciones(pintar("/"));
    const titulos = [...nav.matchAll(/class="panel-grupo-titulo"[^>]*><span>([^<]+)<\/span>/g)].map((m) => m[1]);
    expect(titulos).toEqual(["Crear", "Editar", "Extras", "Publicar", "Avanzado"]);
    // «Mi negocio» es un solo enlace: a la vista, sin grupo que abrir.
    expect(nav).toMatch(/<ul id="[^"]*-negocio"><li><a[^>]*href="\/negocios"/);
    expect(nav).toContain('data-grupo="avanzado"');
    // Los grupos cerrados no muestran sus enlaces (van con `hidden`).
    expect(nav).toMatch(/<ul id="[^"]*-crear" hidden/);
    expect(nav).not.toContain("Modo avanzado");
  });

  it("el grupo de la página donde estás se muestra abierto, también si es de lo avanzado", () => {
    const crear = secciones(pintar("/clips"));
    expect(crear).toMatch(/<ul id="[^"]*-crear">/);
    expect(crear).toMatch(/<ul id="[^"]*-publicar" hidden/);
    const tecnico = secciones(pintar("/trabajos"));
    expect(tecnico).toContain('data-grupo="avanzado"');
    expect(tecnico).toMatch(/<ul id="[^"]*-avanzado">/);
  });

  it("todos los destinos están en un grupo y tienen icono y nombre", () => {
    const grupos = new Set(["inicio", "crear", "editar", "extras", "publicar", "negocio", "avanzado", "pie"]);
    for (const d of DESTINOS) {
      expect(grupos.has(d.grupo), d.id).toBe(true);
      expect(RUTAS_CON_ICONO.has(d.seccion ?? d.ruta), d.id).toBe(true);
    }
    const nav = secciones(pintar("/trabajos"));
    for (const d of DESTINOS.filter((x) => x.grupo === "avanzado" || x.ruta === "/trabajos")) {
      expect(nav, d.id).toContain(`<span class="panel-nombre">${nombre(d)}</span>`);
    }
  });

  it("marca la sección en la que estás, también dentro de un proyecto", () => {
    expect(secciones(pintar("/cuentas"))).toMatch(/<a[^>]*href="\/cuentas"[^>]*aria-current="page"|<a[^>]*aria-current="page"[^>]*href="\/cuentas"/);
    const enProyecto = secciones(pintar("/proyectos/abc"));
    expect(enProyecto.match(/aria-current="page"/g)).toHaveLength(1);
    expect(enProyecto).toMatch(/<a[^>]*href="\/biblioteca"[^>]*aria-current="page"|<a[^>]*aria-current="page"[^>]*href="\/biblioteca"/);
  });

  it("trae el botón para ocultarlo o mostrarlo y el menú del teléfono, los dos atados a las secciones", () => {
    const html = pintar("/");
    const id = /<nav id="([^"]+)"/.exec(html)?.[1];
    expect(id).toBeTruthy();
    expect(html).toMatch(new RegExp(`class="panel-plegar"[^>]*aria-expanded="true"[^>]*aria-controls="${id}"[^>]*aria-label="Ocultar el panel"`));
    expect(html).toMatch(new RegExp(`class="panel-menu"[^>]*aria-expanded="false"[^>]*aria-controls="${id}"`));
  });

  it("se recuerda cerrado antes de pintar, y globals.css lo deja en sólo iconos", () => {
    expect(SCRIPT_PANEL).toContain(JSON.stringify(CLAVE_PANEL));
    expect(SCRIPT_PANEL).toContain('document.documentElement.dataset.panel="cerrado"');
    expect(fs.readFileSync(path.join(process.cwd(), "src", "app", "layout.tsx"), "utf8")).toContain("__html: SCRIPT_PANEL");
    const css = fs.readFileSync(path.join(process.cwd(), "src", "app", "globals.css"), "utf8");
    expect(css).toContain('html[data-panel="cerrado"] { --ancho-panel:');
    expect(css).toContain("body:has(.panel-lateral) { padding-left: var(--ancho-panel); }");
    // El panel del asistente va a la derecha: la página le deja sitio en pantallas anchas.
    expect(css).toContain("html[data-asistente] body { padding-right: var(--ancho-asistente); }");
    expect(fs.readFileSync(path.join(process.cwd(), "src", "components", "chat-asistente.tsx"), "utf8")).toContain("asistente-lateral");
  });

  it("dentro de una app Craft no hay panel", () => {
    expect(pintar("/media/photocraft")).toBe("");
  });
});
