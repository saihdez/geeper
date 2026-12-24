/** La portada «¿Qué vas a crear hoy?»: cada herramienta lleva a algo que existe. */
import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { EspacioCrear, faltaInstalar } from "@/components/espacio-crear";
import { CrearEscena3d } from "@/components/escenas-3d";
import { appCraft } from "@/lib/craft-web";
import { destinosDe } from "@/lib/destinos";
import { GRUPOS_HERRAMIENTAS, HERRAMIENTAS, herramientasDe } from "@/lib/herramientas-inicio";
import { ListaNegocios, SIN_NEGOCIOS } from "@/lib/negocios";
import en from "../mensajes/en.json";
import es from "../mensajes/es.json";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/" }));
const negocios = vi.hoisted(() => vi.fn<() => { lista: ListaNegocios | null; error: string | null }>());
vi.mock("@/components/use-negocios", () => ({ useNegocios: () => negocios() ?? { lista: null, error: null } }));

const paginaExiste = (ruta: string) => {
  const limpia = ruta.split("?")[0]!;
  const media = /^\/media\/([a-z-]+)$/.exec(limpia);
  if (media) return appCraft(media[1]!) !== undefined;
  return fs.existsSync(path.join(process.cwd(), "src", "app", ...limpia.split("/").filter(Boolean), "page.tsx"));
};

describe("herramientas de la portada", () => {
  const empresa = { id: "empresa", nombre: "Tienda Central", enlace: "-" };

  it("permite cambiar de empresa o producto en Inicio junto al enlace de gestión", () => {
    const producto = { id: "producto", empresa: empresa.id, nombre: "Café Brisa", enlace: "-" };
    const lista = ListaNegocios.parse({ activo: producto.id, negocios: [empresa, producto] });
    negocios.mockReturnValueOnce({ lista, error: null });
    const html = renderToStaticMarkup(createElement(EspacioCrear));
    const enlace = html.match(/<a [^>]*href="\/negocios"[^>]*>([\s\S]*?)<\/a>/)?.[1];
    expect(enlace).toContain("Mi negocio");
    expect(enlace).not.toContain("<select");
    const selector = html.match(/<select [^>]*aria-label="Cambiar de negocio"[^>]*>([\s\S]*?)<\/select>/)?.[1];
    expect(selector).toContain('value="empresa">Tienda Central');
    expect(selector).toMatch(/<option [^>]*value="producto"[^>]*selected=""[^>]*>[^<]*Café Brisa/);
  });

  it("muestra el nombre de la única marca sin ofrecer un selector vacío", () => {
    const lista = ListaNegocios.parse({ activo: empresa.id, negocios: [empresa] });
    negocios.mockReturnValueOnce({ lista, error: null });
    const html = renderToStaticMarkup(createElement(EspacioCrear));
    expect(html).toContain("Tienda Central");
    expect(html).not.toContain('aria-label="Cambiar de negocio"');
  });

  it("permite agregar la primera marca y conserva el acceso si falla la carga", () => {
    negocios.mockReturnValueOnce({ lista: SIN_NEGOCIOS, error: null });
    const vacio = renderToStaticMarkup(createElement(EspacioCrear));
    expect(vacio).toContain('href="/negocios"');
    expect(vacio).toContain("Agregar una marca");
    negocios.mockReturnValueOnce({ lista: null, error: "sin red" });
    const error = renderToStaticMarkup(createElement(EspacioCrear));
    expect(error).toContain('href="/negocios"');
    expect(error).toContain("No disponible");
  });

  it("muestra todas las herramientas desde el primer momento, sin tener que desplegarlas", () => {
    const html = renderToStaticMarkup(createElement(EspacioCrear));
    for (const h of HERRAMIENTAS) {
      expect(html.includes(es.herramientas[h.id]), h.id).toBe(true);
    }
    expect(html).not.toMatch(/Ver \d+ más/);
  });

  it("ofrece los accesos de Inicio también fuera del menú lateral", () => {
    const html = renderToStaticMarkup(createElement(EspacioCrear));
    for (const d of destinosDe("inicio").filter((d) => d.ruta !== "/")) {
      expect(html.includes(`href="${d.ruta}"`), d.id).toBe(true);
      expect(html.includes(es.destinos[d.id].titulo), d.id).toBe(true);
    }
  });

  it("muestra lo mismo que el menú, en el mismo orden, y cada una lleva a algo que existe", () => {
    expect(GRUPOS_HERRAMIENTAS).toEqual(["crear", "editar", "publicar"]);
    for (const g of GRUPOS_HERRAMIENTAS) expect(herramientasDe(g).map((h) => h.id), g).toEqual(destinosDe(g).map((d) => d.id));
    for (const h of HERRAMIENTAS) {
      if (!h.escritorio) expect(paginaExiste(h.ruta), h.ruta).toBe(true);
      if (h.app ?? h.escritorio) expect(h.ruta).toBe(`/media/${h.app ?? h.escritorio!.app}`);
    }
  });

  it("cada herramienta tiene su frase en cada idioma, y nada sobra", () => {
    const ids = HERRAMIENTAS.map((h) => h.id).sort();
    expect(Object.keys(es.herramientas).sort()).toEqual(ids);
    expect(Object.keys(en.herramientas).sort()).toEqual(ids);
  });

  it("dice qué programa falta instalar sólo cuando falta", () => {
    const portada = HERRAMIENTAS.find((h) => h.id === "portada")!;
    const video = HERRAMIENTAS.find((h) => h.id === "nuevo")!;
    const media = [{ app: portada.escritorio!.app, nombre: "Avnac", instalada: null }];
    expect(faltaInstalar(portada, media)).toBe("Avnac");
    expect(faltaInstalar(portada, [{ ...media[0]!, instalada: "1.0.0" }])).toBeNull();
    expect(faltaInstalar(portada, null)).toBeNull();
    expect(faltaInstalar(video, media)).toBeNull();
  });

  it("«Un objeto en 3D» llega con la forma ya elegida", () => {
    expect(renderToStaticMarkup(createElement(CrearEscena3d, { plantilla: "objeto" }))).toContain("¿Qué objeto?");
    expect(renderToStaticMarkup(createElement(CrearEscena3d, {}))).not.toContain("¿Qué objeto?");
  });
});
