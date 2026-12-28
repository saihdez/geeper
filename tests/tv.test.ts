/** Las listas M3U/M3U8 se leen en el navegador (src/lib/tv.ts): aquí, que su lectura no cambie de un día a otro. */
import { describe, expect, it } from "vitest";
import { filtrarCanales, gruposDe, leerLista } from "@/lib/tv";

const LISTA = [
  "#EXTM3U",
  '#EXTINF:-1 tvg-logo="https://ejemplo.mx/a.png" group-title="Deportes",Un Canal',
  "https://ejemplo.mx/deportes/a.m3u8",
  "#EXTVLCOPT:http-user-agent=algo",
  '#EXTINF:-1 group-title="Deportes",Otro Canal',
  "https://ejemplo.mx/deportes/b.ts",
  "#EXTINF:-1,Canal sin grupo",
  "http://ejemplo.mx/libre/index.m3u8",
].join("\n");

describe("leerLista", () => {
  it("lee los canales con su nombre, grupo y logo", () => {
    expect(leerLista(LISTA)).toEqual([
      { id: "https://ejemplo.mx/deportes/a.m3u8", nombre: "Un Canal", grupo: "Deportes", logo: "https://ejemplo.mx/a.png", url: "https://ejemplo.mx/deportes/a.m3u8" },
      { id: "https://ejemplo.mx/deportes/b.ts", nombre: "Otro Canal", grupo: "Deportes", logo: null, url: "https://ejemplo.mx/deportes/b.ts" },
      { id: "http://ejemplo.mx/libre/index.m3u8", nombre: "Canal sin grupo", grupo: "", logo: null, url: "http://ejemplo.mx/libre/index.m3u8" },
    ]);
  });

  it("ignora lo que no es un link y quita los links repetidos", () => {
    const canales = leerLista(["#EXTINF:-1,Uno", "https://a.mx/uno.ts", "#Comentario", "no soy un link", "https://a.mx/uno.ts"].join("\n"));
    expect(canales.map((c) => c.url)).toEqual(["https://a.mx/uno.ts"]);
  });

  it("una lista vacía no da canales", () => {
    expect(leerLista("")).toEqual([]);
    expect(leerLista("#EXTM3U\n")).toEqual([]);
  });
});

describe("filtrarCanales y gruposDe", () => {
  const canales = leerLista(LISTA);

  it("sin consulta deja todos, y busca por nombre o grupo sin tildes", () => {
    expect(filtrarCanales(canales, "")).toHaveLength(3);
    expect(filtrarCanales(canales, "deportes").map((c) => c.nombre)).toEqual(["Un Canal", "Otro Canal"]);
    expect(filtrarCanales(canales, "otro canal")).toHaveLength(1);
  });

  it("todas las palabras tienen que coincidir", () => {
    expect(filtrarCanales(canales, "deportes sin")).toEqual([]);
  });

  it("agrupa en el orden en que aparecen y deja los sin grupo al final", () => {
    const grupos = gruposDe(canales);
    expect(grupos.map((g) => g.canales.map((c) => c.nombre))).toEqual([["Un Canal", "Otro Canal"], ["Canal sin grupo"]]);
    // El que no trae grupo queda al final, sin nombre (la pantalla dice «Sin grupo»).
    expect(grupos.at(-1)).toEqual({ nombre: "", canales: [{ id: "http://ejemplo.mx/libre/index.m3u8", nombre: "Canal sin grupo", grupo: "", logo: null, url: "http://ejemplo.mx/libre/index.m3u8" }] });
  });
});
