import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fueraDeLaNube, nombreSeguro, ordenarEn, type EstadoCarpeta, type Pieza } from "@/servicios/mi-carpeta";

let raiz: string;
let base: string;
let copias: EstadoCarpeta["copias"];
const pieza = (o: Partial<Pieza> = {}): Pieza => ({ clave: "medio:1", origen: path.join(raiz, "a.png"), marca: "Farol", tipo: "Imágenes", titulo: "Sala: ¿verde?", fecha: "2026-12-24T10:00:00Z", ...o });
const FOTO = path.join("Farol", "Imágenes", "2026-12-24 Sala ¿verde.png");
const leer = (rel: string) => readFileSync(path.join(base, rel), "utf8");

beforeEach(() => {
  raiz = mkdtempSync(path.join(os.tmpdir(), "geeper-carpeta-"));
  base = path.join(raiz, "mia");
  copias = {};
  writeFileSync(path.join(raiz, "a.png"), "uno");
});
afterEach(() => rmSync(raiz, { recursive: true, force: true }));

describe("Mis creaciones de Geeper", () => {
  it("copia por marca y tipo, una sola vez, y pone al día lo que cambió", async () => {
    expect((await ordenarEn(base, [pieza()], copias)).copiadas).toBe(1);
    expect(leer(FOTO)).toBe("uno");
    expect((await ordenarEn(base, [pieza()], copias)).copiadas).toBe(0);
    writeFileSync(path.join(raiz, "a.png"), "dos, más largo");
    await ordenarEn(base, [pieza()], copias);
    expect(leer(FOTO)).toBe("dos, más largo");
    expect(readdirSync(path.join(base, "Farol", "Imágenes"))).toHaveLength(1);
  });

  it("no pisa lo que la persona cambió ni trae de vuelta lo que borró", async () => {
    await ordenarEn(base, [pieza()], copias);
    writeFileSync(path.join(base, FOTO), "retocada por mí");
    writeFileSync(path.join(raiz, "a.png"), "versión nueva");
    await ordenarEn(base, [pieza()], copias);
    expect(leer(FOTO)).toBe("retocada por mí");
    const nueva = FOTO.replace(".png", " (2).png");
    expect(leer(nueva)).toBe("versión nueva");
    rmSync(path.join(base, nueva));
    await ordenarEn(base, [pieza()], copias);
    expect(existsSync(path.join(base, nueva))).toBe(false);
  });

  it("dos cosas con el mismo nombre no se pisan, y al cambiar de marca se mudan", async () => {
    writeFileSync(path.join(raiz, "b.png"), "otra");
    const b = { clave: "medio:2", origen: path.join(raiz, "b.png") };
    await ordenarEn(base, [pieza(), pieza(b)], copias);
    expect(leer(FOTO)).toBe("uno");
    expect(leer(FOTO.replace(".png", " (2).png"))).toBe("otra");
    await ordenarEn(base, [pieza({ marca: undefined })], copias);
    expect(existsSync(path.join(base, FOTO))).toBe(false);
    expect(leer(FOTO.replace("Farol", "Sin marca"))).toBe("uno");
  });

  it("una web se copia entera y al cambiar no quedan páginas viejas", async () => {
    const sitio = path.join(raiz, "sitio");
    mkdirSync(path.join(sitio, "medios"), { recursive: true });
    writeFileSync(path.join(sitio, "index.html"), "hola");
    writeFileSync(path.join(sitio, "medios", "x.txt"), "x");
    const web = pieza({ clave: "webs:1", origen: sitio, tipo: "Webs", titulo: "Mi web" });
    const dir = path.join("Farol", "Webs", "2026-12-24 Mi web");
    await ordenarEn(base, [web], copias);
    expect(leer(path.join(dir, "medios", "x.txt"))).toBe("x");
    rmSync(path.join(sitio, "medios"), { recursive: true });
    await ordenarEn(base, [web], copias);
    expect(readdirSync(path.join(base, dir))).toEqual(["index.html"]);
  });

  it("no se pone donde OneDrive la subiría a la nube", () => {
    expect(fueraDeLaNube("C:\\Users\\ana\\OneDrive\\Documents", "C:\\Users\\ana")).toBe("C:\\Users\\ana");
    expect(fueraDeLaNube("C:\\Users\\ana\\OneDrive - Empresa\\Documentos", "C:\\Users\\ana")).toBe("C:\\Users\\ana");
    expect(fueraDeLaNube("C:\\Users\\ana\\Documents", "C:\\Users\\ana")).toBe("C:\\Users\\ana\\Documents");
  });

  it("los nombres valen en Windows y no salen de la carpeta", () => {
    expect(nombreSeguro("../../etc: <a>?")).toBe("etc a");
    expect(nombreSeguro("CON")).toBe("_CON");
    expect(nombreSeguro("...")).toBe("Sin nombre");
    expect(nombreSeguro("a".repeat(200))).toHaveLength(70);
  });
});
