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
import en from "../mensajes/en.json";
import es from "../mensajes/es.json";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const paginaExiste = (ruta: string) => {
  const limpia = ruta.split("?")[0]!;
  const media = /^\/media\/([a-z-]+)$/.exec(limpia);
  if (media) return appCraft(media[1]!) !== undefined;
  return fs.existsSync(path.join(process.cwd(), "src", "app", ...limpia.split("/").filter(Boolean), "page.tsx"));
};

describe("herramientas de la portada", () => {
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
