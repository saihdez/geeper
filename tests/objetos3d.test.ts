/**
 * «Un objeto en 3D»: el código de Sculta de cada objeto, cómo se corre Sculta y cómo lo elige «Descríbelo».
 * Con GEEPER_PRUEBAS_REALES=1 además arma cada objeto con Sculta de verdad (lo baja la primera vez, 1,6 MB, a
 * una carpeta temporal; en el procesador, no usa la tarjeta).
 */
import { existsSync, mkdtempSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { adivinarEscena, normalizarSugerencia, Pedido3d, pedidoParaBlender, promptEscena, tituloDe } from "@/servicios/escenas3d";
import { OBJETOS_3D } from "@/lib/escenas3d-catalogo";
import { codigoObjeto, colorSculta, ZONA_TEXTO } from "@/lib/objetos3d";
import { comandoSculta } from "@/lib/sculta";
import { pruebasReales } from "./ayudas/reales";

const colores = { principal: "#d4a017", acento: "#1f2937" };

describe("codigoObjeto", () => {
  it("cada objeto exporta «objeto» con los materiales principal (y acento si lo usa) y sin piezas sueltas", () => {
    for (const o of OBJETOS_3D) {
      const c = codigoObjeto(o.id, colores);
      expect(c.startsWith('units("cm")\n')).toBe(true);
      expect(c).toMatch(/^objeto = /m);
      expect(c).toContain('mat("principal", color=(0.831,0.627,0.09))');
      // Lo que no es «objeto» ni la lámina del texto es una pieza de ayuda (con «_»): no sale en el GLB.
      const nombres = [...c.matchAll(/^([A-Za-z_]\w*) = /gm)].map((m) => m[1]);
      for (const n of nombres) expect(n === "objeto" || n === ZONA_TEXTO || n!.startsWith("_")).toBe(true);
    }
  });
  it("sólo los objetos con texto tienen lámina, y la vista previa la deja fuera", () => {
    for (const o of OBJETOS_3D) {
      expect(codigoObjeto(o.id, colores).includes(`\n${ZONA_TEXTO} = `)).toBe(o.conTexto);
      expect(codigoObjeto(o.id, colores, { zona: false })).not.toMatch(new RegExp(`^${ZONA_TEXTO} = `, "m"));
    }
  });
  it("pasa los colores a 0–1 y aguanta uno inválido", () => {
    expect(colorSculta("#ff8000")).toBe("(1,0.502,0)");
    expect(colorSculta("rojo")).toBe("(0.8,0.8,0.8)");
  });
});

describe("comandoSculta", () => {
  it("corre el CLI con el Node de Geeper (en el escritorio, el de Electron como Node)", () => {
    const c = comandoSculta(["--version"], "/x/sculta.mjs");
    expect(c).toEqual({ cmd: process.execPath, args: ["/x/sculta.mjs", "--version"], env: { ELECTRON_RUN_AS_NODE: "1" } });
  });
});

describe("plantilla «objeto»", () => {
  const pedido = (x: Partial<Pedido3d> = {}) => Pedido3d.parse({ plantilla: "objeto", colores: { fondo: "#101010", fondo2: null, ...colores }, ...x });
  it("por defecto es la taza y rechaza objetos que no están en el catálogo", () => {
    expect(pedido().objeto).toBe("taza");
    expect(() => pedido({ objeto: "nave" as never })).toThrow();
  });
  it("le pasa a Blender el objeto y el GLB de Sculta", () => {
    const b = pedidoParaBlender(pedido({ objeto: "trofeo", texto: "Nº 1" }), { dir: "/d", cuadros: "/d/c", hdri: null, dispositivo: "cpu", modelo: "/d/entradas/objeto.glb" });
    expect(b).toMatchObject({ plantilla: "objeto", objeto: "trofeo", modelo: "/d/entradas/objeto.glb", texto: "Nº 1" });
  });
  it("el título dice qué objeto es", () => {
    expect(tituloDe(pedido({ objeto: "moneda", texto: "10" }))).toBe("Moneda en 3D: «10»");
  });
});

describe("«Descríbelo» con objetos", () => {
  it("reconoce el objeto y elige la plantilla", () => {
    expect(adivinarEscena("una taza roja que gira")).toMatchObject({ plantilla: "objeto", objeto: "taza" });
    expect(adivinarEscena("un trofeo dorado que diga Campeón")).toMatchObject({ plantilla: "objeto", objeto: "trofeo", estilo: "metal" });
    expect(adivinarEscena("un letrero café con «Abierto»")).toMatchObject({ plantilla: "objeto", objeto: "letrero", texto: "Abierto" });
    expect(adivinarEscena("un corazón rosa")).toMatchObject({ plantilla: "objeto", objeto: "corazon" });
  });
  it("con foto o precio sigue siendo el producto en el pedestal", () => {
    expect(adivinarEscena("la foto de mi botella con su precio $20").plantilla).toBe("producto");
  });
  it("el modelo puede elegir el objeto, pero sólo uno del catálogo", () => {
    const base = adivinarEscena("una taza");
    expect(promptEscena("una taza")).toContain('"objeto": una de [taza, botella, trofeo, moneda, letrero, estrella, corazon, engranaje]');
    expect(normalizarSugerencia('{"plantilla":"objeto","objeto":"estrella"}', base).objeto).toBe("estrella");
    expect(normalizarSugerencia('{"plantilla":"objeto","objeto":"cohete"}', base).objeto).toBe("taza");
  });
});

describe.skipIf(!pruebasReales)("Sculta de verdad", () => {
  it("arma cada objeto (GLB) y su vista previa (PNG)", async () => {
    const tmp = mkdtempSync(path.join(os.tmpdir(), "geeper-sculta-"));
    // Sculta lee su carpeta al cargarse: se vuelve a cargar con la temporal.
    process.env.GEEPER_SCULTA_DIR ??= path.join(tmp, "herramientas");
    vi.resetModules();
    const { armarObjeto } = await import("@/lib/sculta");
    for (const o of OBJETOS_3D) {
      const glb = await armarObjeto(o.id, colores, path.join(tmp, o.id), { log: () => {} });
      expect(statSync(glb).size).toBeGreaterThan(1000);
      const png = await armarObjeto(o.id, colores, path.join(tmp, o.id), { log: () => {}, previa: true, tam: 128 });
      expect(existsSync(png)).toBe(true);
    }
  }, 120_000);
});
