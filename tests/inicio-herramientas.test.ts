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
      expect(GRUPOS_HERRAMIENTAS.some((g) => g.id === h.grupo)).toBe(true);
      expect(Boolean(h.ruta) !== Boolean(h.escritorio)).toBe(true);
      if (h.ruta) expect(paginaExiste(h.ruta), h.ruta).toBe(true);
      if (h.app) expect(h.ruta).toBe(`/media/${h.app}`);
    }
  });

  it("dice «se instala una vez» sólo cuando falta el programa", () => {
    const angulos = HERRAMIENTAS.find((h) => h.id === "angulos")!;
    const video = HERRAMIENTAS.find((h) => h.id === "video")!;
    const media = [{ app: "artcraft", nombre: "ArtCraft", instalada: null }];
    expect(faltaInstalar(angulos, media)).toBe("Se instala una vez (ArtCraft)");
    expect(faltaInstalar(angulos, [{ ...media[0]!, instalada: "0.41.1" }])).toBeNull();
    expect(faltaInstalar(angulos, null)).toBeNull();
    expect(faltaInstalar(video, media)).toBeNull();
  });

  it("«Un objeto en 3D» llega con la forma ya elegida", () => {
    expect(renderToStaticMarkup(createElement(CrearEscena3d, { plantilla: "objeto" }))).toContain("¿Qué objeto?");
    expect(renderToStaticMarkup(createElement(CrearEscena3d, {}))).not.toContain("¿Qué objeto?");
  });
});
