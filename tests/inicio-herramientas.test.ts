/** La portada «¿Qué vas a crear hoy?»: cada herramienta lleva a algo que existe. */
import fs from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { faltaInstalar } from "@/components/espacio-crear";
import { CrearEscena3d } from "@/components/escenas-3d";
import { appCraft } from "@/lib/craft-web";
import { GRUPOS_HERRAMIENTAS, HERRAMIENTAS } from "@/lib/herramientas-inicio";
import en from "../mensajes/en.json";
import es from "../mensajes/es.json";

const paginaExiste = (ruta: string) => {
  const limpia = ruta.split("?")[0]!;
  const media = /^\/media\/([a-z-]+)$/.exec(limpia);
  if (media) return appCraft(media[1]!) !== undefined;
  return fs.existsSync(path.join(process.cwd(), "src", "app", ...limpia.split("/").filter(Boolean), "page.tsx"));
};

describe("herramientas de la portada", () => {
  it("cada una tiene un grupo, un id único y un destino que existe", () => {
    expect(new Set(HERRAMIENTAS.map((h) => h.id)).size).toBe(HERRAMIENTAS.length);
    for (const h of HERRAMIENTAS) {
      expect(GRUPOS_HERRAMIENTAS.includes(h.grupo)).toBe(true);
      expect(Boolean(h.ruta) !== Boolean(h.escritorio)).toBe(true);
      if (h.ruta) expect(paginaExiste(h.ruta), h.ruta).toBe(true);
      if (h.app) expect(h.ruta).toBe(`/media/${h.app}`);
    }
  });

  it("cada herramienta tiene nombre y descripción en cada idioma, y nada sobra", () => {
    const ids = HERRAMIENTAS.map((h) => h.id).sort();
    expect(Object.keys(es.herramientas).sort()).toEqual(ids);
    expect(Object.keys(en.herramientas).sort()).toEqual(ids);
  });

  it("dice qué programa falta instalar sólo cuando falta", () => {
    const portada = HERRAMIENTAS.find((h) => h.id === "portada")!;
    const video = HERRAMIENTAS.find((h) => h.id === "video")!;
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
