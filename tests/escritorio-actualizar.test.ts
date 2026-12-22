/** Actualizar la app de escritorio sin reinstalar (escritorio/actualizar.ts, docs/ESCRITORIO.md). */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { appDeMac, armadaAMano, CANAL_INTEGRACION, canalDe, cuadroListo, cuadroSinNovedad, esMayor, hayTareasEnMarcha, leerVersionMac, macReemplazable, paqueteLinux } from "../escritorio/actualizar";
import { plantillaMenu } from "../escritorio/reglas";

const flujo = fs.readFileSync(path.join(__dirname, "..", ".github", "workflows", "escritorio.yml"), "utf8");
const pkg = (actualizaciones: unknown) => ({ name: "geeper", geeper: { actualizaciones } });

describe("canal de actualizaciones", () => {
  it("sólo releases de GitHub por https, en Windows, macOS y el AppImage de Linux", () => {
    const integ = "https://github.com/saihdez/geeper/releases/download/integracion";
    const ultima = "https://github.com/saihdez/geeper/releases/latest/download";
    expect(canalDe(pkg(integ), "win32")).toBe(integ);
    expect(canalDe(pkg(ultima), "win32")).toBe(ultima);
    expect(canalDe(pkg(integ), "darwin")).toBe(integ); // con escritorio/actualizar-mac.ts
    expect(canalDe(pkg(integ), "freebsd")).toBeNull();
    expect(canalDe(pkg(integ), "linux")).toBeNull(); // sin saber cómo se instaló
    expect(canalDe(pkg(integ), "linux", "appimage")).toBe(integ);
    expect(canalDe(pkg(integ), "linux", "deb")).toBe(integ);
    for (const malo of ["http://github.com/a/b/releases/download/x", "https://evil.com/a/b/releases/download/x", "https://github.com/a/b/releases/download/x/../../y", "https://github.com.evil.com/a/b/releases/latest/download", 42, null]) {
      expect(canalDe(pkg(malo), "win32")).toBeNull();
    }
  });
  it("reconoce cómo se instaló en Linux; APPIMAGE manda", () => {
    expect(paqueteLinux("/home/x/Geeper.AppImage", null)).toBe("appimage");
    expect(paqueteLinux("/home/x/Geeper.AppImage", "deb")).toBe("appimage");
    expect(paqueteLinux(undefined, "deb\n")).toBe("deb");
    expect(paqueteLinux(undefined, "rpm")).toBeNull();
    expect(paqueteLinux(undefined, null)).toBeNull();
  });
  it("un instalador armado a mano sigue el canal de integración y se reconoce", () => {
    expect(canalDe(pkg(CANAL_INTEGRACION), "win32")).toBe(CANAL_INTEGRACION);
    expect(armadaAMano({ geeper: { actualizaciones: CANAL_INTEGRACION, aMano: true } })).toBe(true);
    expect(armadaAMano(pkg(CANAL_INTEGRACION))).toBe(false);
    expect(armadaAMano(null)).toBe(false);
  });
  it("un instalador sin canal no se actualiza solo", () => {
    expect(canalDe({ name: "geeper", version: "0.1.0" }, "win32")).toBeNull();
    expect(canalDe(null, "win32")).toBeNull();
  });
});

describe("cuándo reiniciar", () => {
  it("con tareas en cola o en curso recomienda esperar a cerrar; ante la duda, también", () => {
    expect(hayTareasEnMarcha({ trabajos: [{ estado: "hecho" }, { estado: "fallido" }, { estado: "pausado" }] })).toBe(false);
    expect(hayTareasEnMarcha({ trabajos: [{ estado: "corriendo" }] })).toBe(true);
    expect(hayTareasEnMarcha({ trabajos: [{ estado: "pendiente" }] })).toBe(true);
    expect(hayTareasEnMarcha(null)).toBe(true);
    expect(cuadroListo("0.1.80", true).defaultId).toBe(1);
    expect(cuadroListo("0.1.80", false).defaultId).toBe(0);
    expect(cuadroListo("0.1.80", true).detail).toMatch(/tareas en marcha/);
  });
  it("los textos son simples y dicen que los proyectos no se tocan", () => {
    const c = cuadroListo("0.1.80", false);
    expect(c.buttons).toEqual(["Reiniciar y actualizar", "Al cerrar Geeper"]);
    expect(c.message).toContain("0.1.80");
    // El .deb no se instala al cerrar (pediría la contraseña): no se promete.
    expect(cuadroListo("0.1.80", true, false).buttons[1]).toBe("Más tarde");
    expect(cuadroListo("0.1.80", true, false).detail).not.toMatch(/cuando cierres/);
    expect(c.detail).toMatch(/proyectos no se tocan/);
    expect(cuadroSinNovedad("al-dia", "0.1.80").detail).toContain("0.1.80");
    for (const t of [c.detail, cuadroSinNovedad("sin-canal", "x").detail, cuadroSinNovedad("fallo", "x").detail]) {
      expect(t).not.toMatch(/https?:|\.yml|electron|release/i);
    }
  });
});

describe("menú y CI", () => {
  it("«Buscar actualizaciones» sólo aparece donde la app se actualiza sola", () => {
    const nada = () => {};
    const textos = (m: ReturnType<typeof plantillaMenu>) => JSON.stringify(m.map((i) => i.submenu));
    expect(textos(plantillaMenu(false, { abrirProyectos: nada, abrirRegistros: nada, herramientasDesarrollo: nada, buscarActualizaciones: nada }))).toContain("Buscar actualizaciones");
    expect(textos(plantillaMenu(true, { abrirProyectos: nada, abrirRegistros: nada, herramientasDesarrollo: nada }))).not.toContain("Buscar actualizaciones");
  });
  it("cada build de integración sube de versión y lleva el canal de su release", () => {
    expect(flujo).toMatch(/GEEPER_VERSION=0\.1\.\$GITHUB_RUN_NUMBER/);
    expect(flujo).toMatch(/canal="https:\/\/github\.com\/\$GITHUB_REPOSITORY\/releases\/download\/integracion"/);
    // Todos los sistemas, también macOS, llevan el canal.
    expect(flujo).toMatch(/if \[\[ -n "\$canal" \]\]; then echo "GEEPER_ACTUALIZACIONES=\$canal"/);
    expect(flujo).not.toMatch(/RUNNER_OS" != macOS/);
  });
  it("la release lleva lo que la app necesita para actualizarse (latest.yml y .blockmap) y borra los instaladores viejos", () => {
    const integ = flujo.slice(flujo.indexOf("  integracion:"), flujo.indexOf("  release:"));
    expect(integ).toMatch(/dist-escritorio\/\*\.blockmap/);
    expect(integ).toMatch(/dist-escritorio\/latest\*\.yml/);
    expect(integ).toMatch(/gh release delete-asset integracion/);
    // El .zip de macOS es lo que baja la app de Mac para actualizarse.
    expect(integ).toMatch(/dist-escritorio\/\*\.zip/);
    expect(integ).toMatch(/for ext in [^\n]*\bzip\b/);
    expect(fs.readFileSync(path.join(__dirname, "..", "escritorio", "electron-builder.yml"), "utf8")).toMatch(/- target: zip/);
    const rel = flujo.slice(flujo.indexOf("  release:"));
    expect(rel).toMatch(/dist-escritorio\/latest\*\.yml/);
    expect(rel).toMatch(/dist-escritorio\/\*\.blockmap/);
  });
});

describe("actualizar en macOS", () => {
  const yml = `version: 0.1.91
files:
  - url: Geeper-0.1.91-arm64-mac.zip
    sha512: QUJDRA==
    size: 312345678
  - url: Geeper-0.1.91-arm64.dmg
    sha512: RUZHSA==
    size: 320000000
path: Geeper-0.1.91-arm64-mac.zip
sha512: QUJDRA==
releaseDate: '2026-12-17T08:00:00.000Z'
`;
  it("lee la versión y el .zip de esta Mac, con su huella", () => {
    expect(leerVersionMac(yml, "arm64")).toEqual({ version: "0.1.91", archivo: "Geeper-0.1.91-arm64-mac.zip", sha512: "QUJDRA==", tamano: 312345678 });
    expect(leerVersionMac(yml.replace("version: 0.1.91", "version: '0.1.91'"), "arm64")?.version).toBe("0.1.91");
  });
  it("no acepta rutas ni otra dirección, ni un archivo que no sea .zip", () => {
    expect(leerVersionMac(yml.replace("Geeper-0.1.91-arm64-mac.zip\n", "../../Geeper.zip\n"), "arm64")).toBeNull();
    expect(leerVersionMac(yml.replace("Geeper-0.1.91-arm64-mac.zip\n", "https://evil.com/Geeper.zip\n"), "arm64")).toBeNull();
    expect(leerVersionMac("files: []", "arm64")).toBeNull();
    // Sin .zip de esta arquitectura no se elige el de otra.
    expect(leerVersionMac(yml, "x64")).toBeNull();
  });
  it("compara versiones por números", () => {
    expect(esMayor("0.1.100", "0.1.99")).toBe(true);
    expect(esMayor("0.1.91", "0.1.91")).toBe(false);
    expect(esMayor("0.1.90", "0.1.91")).toBe(false);
    expect(esMayor("1.0.0", "0.9.999")).toBe(true);
    expect(esMayor("v0.2.0", "0.1.5")).toBe(true);
  });
  it("sólo se cambia sola una app instalada (no traslocada ni abierta desde el .dmg)", () => {
    expect(appDeMac("/Applications/Geeper.app/Contents/MacOS/Geeper")).toBe("/Applications/Geeper.app");
    expect(appDeMac("/usr/bin/node")).toBeNull();
    expect(macReemplazable("/Applications/Geeper.app")).toBe(true);
    expect(macReemplazable("/private/var/folders/x/AppTranslocation/ABC/d/Geeper.app")).toBe(false);
    expect(macReemplazable("/Volumes/Geeper 0.1.91/Geeper.app")).toBe(false);
    expect(macReemplazable(null)).toBe(false);
  });
});

describe("aviso mientras se actualiza", () => {
  it("dice a qué versión va, en qué etapa está y tiene una barra con porcentaje", async () => {
    const { paginaActualizando, guionPaso, PASOS_ACTUALIZANDO } = await import("../escritorio/actualizar");
    const w = paginaActualizando("0.1.93");
    expect(w).toContain("Actualizando Geeper a la versión 0.1.93");
    expect(w).toContain(PASOS_ACTUALIZANDO.cerrando.texto);
    expect(w).toContain('role="progressbar"');
    expect(paginaActualizando("<b>")).not.toContain("<b>");
    expect(guionPaso("instalando")).toBe(`paso(70, ${JSON.stringify(PASOS_ACTUALIZANDO.instalando.texto)})`);
    expect(PASOS_ACTUALIZANDO.cerrando.pct).toBeLessThan(PASOS_ACTUALIZANDO.instalando.pct);
    expect(PASOS_ACTUALIZANDO.abriendo.pct).toBeGreaterThan(PASOS_ACTUALIZANDO.instalando.pct);
  });
  it("con «Reiniciar y actualizar» se ve en los tres sistemas y el instalador de Windows no va en silencio", () => {
    const main = fs.readFileSync(path.join(__dirname, "..", "escritorio", "main.ts"), "utf8");
    expect(main).toContain("quitAndInstall(!instalarAlSalir.relanzar, instalarAlSalir.relanzar)");
    expect(main).toContain("if (instalarAlSalir?.relanzar) mostrarActualizando();");
    expect(main).toContain('avanzarAviso(process.platform === "win32" ? "instalandoWindows" : "instalando")');
  });
});
