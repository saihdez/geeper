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

const pintar = (r: string) => {
  ruta = r;
  return renderToStaticMarkup(createElement(Barra));
};
const secciones = (html: string) => /<nav[^>]*aria-label="Secciones"[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? "";

describe("panel de la izquierda", () => {
  it("arriba va «Mi negocio», después lo de inicio y los grupos abiertos; al final, Ayuda", () => {
    const nav = secciones(pintar("/"));
    const titulos = [...nav.matchAll(/class="panel-grupo-titulo"[^>]*><span>([^<]+)<\/span>/g)].map((m) => m[1]);
    expect(titulos).toEqual(["Crear", "Publicar"]);
    expect(nav.indexOf('href="/negocios"')).toBeGreaterThan(-1);
    expect(nav.indexOf('href="/negocios"')).toBeLessThan(nav.indexOf('href="/biblioteca"'));
    expect(nav.match(/href="\/negocios"/g)).toHaveLength(1);
    expect(nav.match(/class="panel-grupo-titulo"[^>]*aria-expanded="true"/g)).toHaveLength(2);
    expect(nav).not.toMatch(/<ul[^>]*hidden/);
    expect(nav).toContain('href="/ayuda"');
  });

  it("dentro de una herramienta siguen visibles las de los otros grupos", () => {
    const crear = secciones(pintar("/clips"));
    expect(crear).toMatch(/<ul id="[^"]*-crear">/);
    expect(crear).toMatch(/<ul id="[^"]*-publicar">/);
  });

  it("todos los destinos tienen icono; los que van aparte o dentro de otra no salen en el menú y los demás una sola vez", () => {
    const nav = secciones(pintar("/"));
    for (const d of DESTINOS) {
      expect(RUTAS_CON_ICONO.has(d.seccion ?? d.ruta), d.id).toBe(true);
      expect(nav.split(`href="${d.ruta}"`).length - 1, d.id).toBe(d.grupo === "aparte" || d.dentroDe ? 0 : 1);
    }
  });

  it("lo que va como pestaña marca en el menú su sección", () => {
    for (const [pagina, entrada] of [["/foto-a-3d", "/escenas-3d"], ["/lugar-3d", "/escenas-3d"], ["/modelos-3d", "/escenas-3d"], ["/clips/abc", "/nuevo"], ["/editar/foto", "/imagen"], ["/invitaciones/abc", "/webs/nueva"], ["/resultados", "/cuentas"], ["/programas", "/media"], ["/videos", "/biblioteca"]]) {
      expect(secciones(pintar(pagina!)), pagina).toMatch(new RegExp(`<a[^>]*aria-current="page"[^>]*href="${entrada}"|<a[^>]*href="${entrada}"[^>]*aria-current="page"`));
    }
    expect(secciones(pintar("/escenas-3d"))).toContain('<span class="panel-nombre">3D</span>');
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
