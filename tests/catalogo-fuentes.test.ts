/** Media → Fuentes: el catálogo de Google Fonts, instalar letras y usarlas en los videos. */
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  carasDelCss, catalogoFuentes, cssInstaladas, esArchivoLetra, fuenteInstalada, fuentesInstaladas, instalarFuente,
  leerMetadata, marcarFavorita, favoritasFuentes, quitarFuente, slugFamilia, urlCssFamilia,
} from "@/lib/catalogo-fuentes";
import { fuentesParaProyecto } from "@/lib/fuentes-letra";
import { filtrarFuentes, type DatosFuentes } from "@/components/media-fuentes";
import es from "@/i18n/mensajes-es";

const familia = (family: string, extra: Record<string, unknown> = {}) => ({
  family, category: "Sans Serif", subsets: ["menu", "latin"], fonts: { "400": {}, "700": {}, "400i": {} }, axes: [],
  popularity: 5, trending: 9, dateAdded: "2020-01-01", ...extra,
});
const metadata = (lista: unknown[]) => `)]}'\n${JSON.stringify({ familyMetadataList: lista })}`;
const TTF = Buffer.concat([Buffer.from([0, 1, 0, 0]), Buffer.alloc(200, 7)]);

describe("leerMetadata", () => {
  it("deja sólo las que escriben español, con sus pesos ordenados", () => {
    const l = leerMetadata(metadata([
      familia("Zeta", { fonts: { "700": {}, "400i": {}, "400": {}, "1000": {} } }),
      familia("Árabe sola", { subsets: ["arabic"] }),
      familia("Adobe Blank"),
      familia("Alfa", { category: "Handwriting", axes: [{ tag: "wght" }] }),
      familia("Rara", { category: "Otra" }),
    ]));
    expect(l.map((f) => f.familia)).toEqual(["Alfa", "Zeta"]);
    expect(l[1]!.variantes).toEqual(["400", "400i", "700"]);
    expect(l[0]).toMatchObject({ categoria: "mano", variable: true });
  });
  it("avisa si el formato no es el esperado", () => {
    expect(() => leerMetadata("<html>")).toThrow();
  });
});

describe("urlCssFamilia y carasDelCss", () => {
  it("pide todos los pesos en el orden que exige Google", () => {
    expect(urlCssFamilia({ familia: "Abhaya Libre", variantes: ["400", "400i", "700"] }))
      .toBe("https://fonts.googleapis.com/css2?family=Abhaya+Libre:ital,wght@0,400;0,700;1,400");
  });
  it("lee las caras y sólo acepta archivos de fonts.gstatic.com", () => {
    const css = `@font-face { font-family: 'A'; font-style: normal; font-weight: 400; src: url(https://fonts.gstatic.com/s/a/1.ttf) format('truetype'); }
@font-face { font-family: 'A'; font-style: italic; font-weight: 400; src: url(https://fonts.gstatic.com/s/a/2.ttf) format('truetype'); }
@font-face { font-family: 'A'; font-style: normal; font-weight: 700; src: url(https://malo.example/x.ttf) format('truetype'); }`;
    expect(carasDelCss(css)).toEqual([
      { estilo: "normal", peso: 400, url: "https://fonts.gstatic.com/s/a/1.ttf" },
      { estilo: "italic", peso: 400, url: "https://fonts.gstatic.com/s/a/2.ttf" },
    ]);
  });
  it("esArchivoLetra reconoce TTF y OTF y rechaza otra cosa", () => {
    expect(esArchivoLetra(TTF)).toBe(true);
    expect(esArchivoLetra(Buffer.concat([Buffer.from("OTTO"), Buffer.alloc(20)]))).toBe(true);
    expect(esArchivoLetra(Buffer.from("<html>no es una letra</html>"))).toBe(false);
  });
});

describe("instalar, usar y quitar", () => {
  const antes = process.env.GEEPER_DATA;
  let dir = "";
  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "geeper-letras-"));
    process.env.GEEPER_DATA = dir;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (url.startsWith("https://fonts.google.com/metadata/fonts")) {
        return new Response(metadata([familia("Abel"), ...Array.from({ length: 120 }, (_, i) => familia(`Relleno ${i}`))]));
      }
      if (url.startsWith("https://fonts.googleapis.com/css2")) {
        return new Response(`@font-face { font-style: normal; font-weight: 400; src: url(https://fonts.gstatic.com/s/abel/r.ttf) format('truetype'); }
@font-face { font-style: normal; font-weight: 700; src: url(https://fonts.gstatic.com/s/abel/b.ttf) format('truetype'); }`);
      }
      if (url.startsWith("https://fonts.gstatic.com/")) return new Response(new Uint8Array(TTF));
      return new Response("no", { status: 404 });
    }));
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    if (antes === undefined) delete process.env.GEEPER_DATA;
    else process.env.GEEPER_DATA = antes;
    await rm(dir, { recursive: true, force: true });
  });

  it("baja el catálogo y lo guarda", async () => {
    const c = await catalogoFuentes({ forzar: true });
    expect(c?.lista.some((f) => f.familia === "Abel")).toBe(true);
  });

  it("instala todos los pesos y la deja lista para los videos", async () => {
    const f = await instalarFuente("abel");
    expect(f.familia).toBe("Abel");
    expect(f.caras.map((c) => c.archivo)).toEqual(["400.ttf", "700.ttf"]);
    expect(fuentesInstaladas().map((x) => x.familia)).toEqual(["Abel"]);
    const p = fuentesParaProyecto(["Abel"]);
    expect(p.locales).toEqual(["Abel"]);
    expect(Object.keys(p.archivos)).toEqual(["assets/fuentes/abel/400.ttf", "assets/fuentes/abel/700.ttf"]);
    expect(p.css).toContain('format("truetype")');
    expect(cssInstaladas(fuentesInstaladas(), "/api/fuentes/archivo")).toContain('url("/api/fuentes/archivo/abel/700.ttf")');
  });

  it("rechaza una letra que no está en el catálogo", async () => {
    await expect(instalarFuente("No Existe")).rejects.toThrow(/no está en Google Fonts/);
  });

  it("favoritas y quitar", async () => {
    expect(await marcarFavorita("Abel", true)).toEqual(["Abel"]);
    expect(await favoritasFuentes()).toEqual(["Abel"]);
    expect(await marcarFavorita("abel", false)).toEqual([]);
    await quitarFuente("Abel");
    expect(fuenteInstalada("Abel")).toBeNull();
    expect(slugFamilia("  Abhaya Libre ")).toBe("abhaya-libre");
  });
});

describe("filtrarFuentes", () => {
  const d: DatosFuentes = {
    catalogo: [
      ["Abel", "sans", 1, 0, 30, 5, "2012-01-01"],
      ["Lora", "serif", 4, 1, 10, 50, "2015-01-01"],
      ["Caveat", "mano", 4, 1, 20, 1, "2019-01-01"],
    ],
    comprobado: null, instaladas: [{ familia: "Caveat", estilos: 4 }], enGeeper: ["Lora"], favoritas: ["Abel"],
  };
  const base = { sub: "todas" as const, categoria: "todas" as const, orden: "popular" as const, soloVariables: false, variosEstilos: false };
  it("ordena y filtra por categoría, búsqueda y pestaña", () => {
    expect(filtrarFuentes(d, base, "").map((f) => f[0])).toEqual(["Lora", "Caveat", "Abel"]);
    expect(filtrarFuentes(d, { ...base, orden: "tendencia" }, "").map((f) => f[0])).toEqual(["Caveat", "Abel", "Lora"]);
    expect(filtrarFuentes(d, { ...base, categoria: "mano" }, "").map((f) => f[0])).toEqual(["Caveat"]);
    expect(filtrarFuentes(d, base, "remates", (c) => es.media.fuentes.categorias[c]).map((f) => f[0])).toEqual(["Lora", "Abel"]);
    expect(filtrarFuentes(d, { ...base, sub: "instaladas" }, "").map((f) => f[0])).toEqual(["Lora", "Caveat"]);
    expect(filtrarFuentes(d, { ...base, sub: "favoritas" }, "").map((f) => f[0])).toEqual(["Abel"]);
    expect(filtrarFuentes(d, { ...base, soloVariables: true, variosEstilos: true }, "").map((f) => f[0])).toEqual(["Lora", "Caveat"]);
  });
});
