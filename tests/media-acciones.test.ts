import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { desinstalar, guionAcceso, pngAIco, seBorra } from "@/servicios/media-acciones";
import { abrirPrograma, motivoCierre, ventanaAbierta } from "@/lib/ventana-integrada";

const temporal = () => mkdtempSync(path.join(os.tmpdir(), "geeper-acciones-"));

describe("acciones del menú de Apps", () => {
  it("desinstalar borra el programa y sus versiones, y conserva los datos de la persona", async () => {
    const dir = temporal();
    try {
      for (const n of ["0.2.1", "0.1.0+82fee0c", ".instalando-x", "actual", "datos", "navegador"]) mkdirSync(path.join(dir, n));
      await desinstalar({ id: "anicraft", nombre: "AniCraft", dir, instalando: false });
      expect(readdirSync(dir).sort()).toEqual(["datos", "navegador"]);
      await expect(desinstalar({ id: "anicraft", nombre: "AniCraft", dir, instalando: true })).rejects.toThrow("se está instalando");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    expect(seBorra("datos")).toBe(false);
  });

  it("el acceso directo no deja salir de las comillas y el ícono lleva el PNG adentro", () => {
    const g = guionAcceso({ nombre: "D'Arte", programa: "C:\\p.exe", args: "abrir /media/x", icono: null });
    expect(g).toContain("'D''Arte.lnk'");
    expect(g).not.toContain("IconLocation");
    const png = Buffer.alloc(40);
    png.writeUInt32BE(256, 16);
    png.writeUInt32BE(64, 20);
    const ico = pngAIco(png);
    expect([ico.readUInt16LE(2), ico[6], ico[7], ico.readUInt32LE(14), ico.readUInt32LE(18)]).toEqual([1, 0, 64, 40, 22]);
    expect(ico.subarray(22).equals(png)).toBe(true);
  });
});

describe.runIf(process.platform === "linux")("programas en su propia ventana", () => {
  it("no abre dos copias", async () => {
    const dir = temporal();
    try {
      const ruta = path.join(dir, "app");
      writeFileSync(ruta, "#!/bin/sh\nexec sleep 6\n", { mode: 0o755 });
      const p = { id: "en-ventana", ruta, cwd: dir };
      const [a, b] = await Promise.all([abrirPrograma(p, "ventana"), abrirPrograma(p, "ventana")]);
      expect(a.donde).toBe("ventana");
      expect(b).toBe(a);
      expect(ventanaAbierta("en-ventana")).toBe(true);
      await expect(abrirPrograma(p, "ventana")).resolves.toMatchObject({ motivo: expect.stringContaining("Ya estaba abierto") });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("si se cierra al abrir lo dice, con la pieza que falta", async () => {
    const dir = temporal();
    try {
      const ruta = path.join(dir, "app");
      writeFileSync(ruta, "#!/bin/sh\necho 'Library libx.so could not be loaded.' >&2\nexit 101\n", { mode: 0o755 });
      await expect(abrirPrograma({ id: "se-cae", ruta, cwd: dir }, "ventana")).rejects.toThrow("le falta libx.so");
      expect(ventanaAbierta("se-cae")).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
    expect(motivoCierre("")).toContain("se cerró al abrir");
  });
});
