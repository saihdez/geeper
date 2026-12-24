import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { strFromU8, unzipSync } from "fflate";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { aplicar } from "@/lib/webs/acciones";
import { compilar } from "@/lib/webs/compilar";
import { conDibujo, DIBUJOS } from "@/lib/webs/dibujos";
import { cambiarWeb, crearWeb, vistaPrevia, zipVigente } from "@/servicios/webs/disco";

let tmp: string;
let antes: string | undefined;
beforeAll(async () => {
  tmp = await fs.mkdtemp(path.join(os.tmpdir(), "geeper-dibujos-"));
  antes = process.env.GEEPER_DATA;
  process.env.GEEPER_DATA = tmp;
});
afterAll(async () => {
  if (antes === undefined) delete process.env.GEEPER_DATA;
  else process.env.GEEPER_DATA = antes;
  await fs.rm(tmp, { recursive: true, force: true });
});

const crear = (preset: "tienda" | "restaurante") => crearWeb({ negocio: { nombre: "Prueba", preset, idioma: "es", whatsapp: "8888 8888" }, objetivo: "vender" });
const portada = (w: Awaited<ReturnType<typeof crear>>) => w.secciones.find((s) => s.tipo === "portada")!;

describe("dibujos de la portada", () => {
  it("una tienda sale con su dibujo, y el .zip lleva sólo ese código y su licencia", async () => {
    const web = await crear("tienda");
    expect(portada(web)).toMatchObject({ variante: "lateral", datos: { dibujo: "basket" } });
    const zip = unzipSync(await zipVigente(web.id));
    expect(strFromU8(zip["index.html"]!)).toContain('data-dibujo="basket"');
    expect(strFromU8(zip["web.js"]!).match(/\/\*! Hairline [\d.]+ \((\w+)\)/g)).toHaveLength(1);
    expect(strFromU8(zip["licencia-dibujo.txt"]!)).toContain("MIT License");
    expect(await vistaPrevia(web.id)).toContain("(basket), MIT");
  });

  it("un restaurante sale sin dibujo ni código de más, y se le puede poner, cambiar y quitar", async () => {
    const web = await crear("restaurante");
    expect(portada(web).datos.dibujo).toBeUndefined();
    const zip = unzipSync(await zipVigente(web.id));
    expect(strFromU8(zip["web.js"]!)).not.toContain("Hairline");
    expect(zip["licencia-dibujo.txt"]).toBeUndefined();
    const con = await cambiarWeb(web.id, { accion: "dibujo", seccion: "portada", dibujo: "terrain" });
    expect(compilar(con).cuerpo).toContain('data-dibujo="terrain"');
    // Cambiar un texto no se lo lleva.
    const texto = aplicar(con, { accion: "textos", seccion: "portada", datos: { titulo: "Otro" } });
    expect(portada(texto).datos.dibujo).toBe("terrain");
    const sin = await cambiarWeb(web.id, { accion: "dibujo", seccion: "portada", dibujo: null });
    expect(compilar(sin).cuerpo).not.toContain("data-dibujo");
    await expect(cambiarWeb(web.id, { accion: "dibujo", seccion: "preguntas", dibujo: "hub" })).rejects.toThrow(/portada/);
  });

  it("con foto manda la foto", async () => {
    const web = await crear("tienda");
    const s = { ...portada(web), datos: { titulo: "x", imagenes: ["foto.webp"] } };
    expect(conDibujo([s], "hub", true)).toEqual([s]);
    const ambas = { ...web, secciones: [{ ...s, datos: { ...s.datos, dibujo: "hub" as const } }] };
    expect(compilar(ambas).cuerpo).not.toContain("data-dibujo");
  });

  it("los archivos son de la versión instalada y no cierran la etiqueta script", async () => {
    const { version } = JSON.parse(await fs.readFile("node_modules/@lucasmarkes/hairline/package.json", "utf8")) as { version: string };
    for (const id of DIBUJOS) {
      const js = await fs.readFile(`public/dibujos/${id}.js`, "utf8");
      expect(js.startsWith(`/*! Hairline ${version} (${id})`), `corre pnpm dibujos:web (${id})`).toBe(true);
      expect(js).not.toMatch(/<\/script/i);
    }
  });
});
