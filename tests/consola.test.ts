import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  abrirJuegoConsola, archivoConsola, argsSonido, argsTextura, cambiosConsola, crearJuegoConsola, explicarError, largoMaximo,
  leerIndice, leerMeta, listaConsola, nombreDeArchivo, ponerPieza, quitarPieza, zipCambios,
} from "@/lib/consola";
import { ffmpeg } from "@/lib/media";
import { PYTHON_SISTEMA } from "@/lib/plataforma";
import { FFMPEG } from "@/lib/rutas";

const ISO = path.join(__dirname, "fixtures-consola", "juego-prueba.iso");

describe("consola: lo que no necesita Python", () => {
  it("el nombre sale del archivo, sin extensión ni guiones bajos", () => {
    expect(nombreDeArchivo("Mi_Juego (USA).iso")).toBe("Mi Juego (USA)");
    expect(nombreDeArchivo(".iso")).toBe("Mi juego");
  });

  it("la imagen se lleva al tamaño justo de la textura, llenándola y recortando el centro", () => {
    const a = argsTextura("in.jpg", 64, 32, "out.png");
    expect(a.join(" ")).toContain("scale=64:32:force_original_aspect_ratio=increase");
    expect(a.join(" ")).toContain("crop=64:32,format=rgba");
  });

  it("el audio queda mono, a la frecuencia del original y un poco más corto que él, con un final suave", () => {
    const a = argsSonido("in.mp3", 22050, 2, "out.wav");
    expect(a).toEqual(expect.arrayContaining(["-ac", "1", "-ar", "22050", "-t", "1.950", "-c:a", "pcm_s16le"]));
    expect(a.join(" ")).toContain("afade=t=out");
    expect(largoMaximo(0.2)).toBeCloseTo(0.18);
    expect(largoMaximo(0)).toBe(0.05);
  });

  it("los errores de las herramientas se dicen simple y sin rutas", () => {
    expect(explicarError("refused: s2.vag would be 12656 bytes of ADPCM")).toMatch(/más corto/);
    expect(explicarError("no parece la imagen de un disco (ISO o BIN): x")).toMatch(/PS2/);
    expect(explicarError("falló /home/alguien/geeper-data/x")).not.toContain("/home");
  });

  it("sólo se sirven PNG y WAV de vista/ y cambios/", () => {
    expect(archivoConsola("mi-juego-abc123", "vista/t1.png")).toMatch(/vista[\\/]t1\.png$/);
    expect(archivoConsola("mi-juego-abc123", "cambios/s3.wav")).toMatch(/s3\.wav$/);
    for (const malo of ["disco/SYSTEM.CNF", "vista/../juego.json", "piezas/t1.tm2", "vista/t1.png/../../x", "../x.png"]) {
      expect(() => archivoConsola("mi-juego-abc123", malo), malo).toThrow();
    }
    expect(() => archivoConsola("../otro", "vista/t1.png")).toThrow();
  });
});

const hayPython = (() => {
  try {
    execFileSync(PYTHON_SISTEMA, ["--version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

describe.skipIf(!hayPython || !existsSync(FFMPEG))("consola: abrir, cambiar y volver con un disco de prueba", () => {
  let datos: string;
  let id: string;
  const antes = process.env.GEEPER_DATA;
  const log = () => {};

  beforeAll(async () => {
    datos = await fs.mkdtemp(path.join(os.tmpdir(), "geeper-consola-"));
    process.env.GEEPER_DATA = datos;
    const subida = path.join(datos, "subida.iso");
    await fs.copyFile(ISO, subida);
    id = (await crearJuegoConsola("Juego_de_prueba.iso", subida)).id;
  });

  afterAll(async () => {
    if (antes === undefined) delete process.env.GEEPER_DATA;
    else process.env.GEEPER_DATA = antes;
    await fs.rm(datos, { recursive: true, force: true });
  });

  it("abre el disco: texturas y sonidos, también dentro del archivo empaquetado, sin repetidos", async () => {
    const etapas: string[] = [];
    const m = await abrirJuegoConsola(id, { log, etapa: async (e) => void etapas.push(e) });
    expect(m).toMatchObject({ estado: "listo", nombre: "Juego de prueba", serial: "SLUS-20312", texturas: 2, sonidos: 1 });
    expect(etapas).toContain("Buscando texturas y sonidos");
    // La imagen ya se copió: no queda duplicada.
    expect(existsSync(path.join(datos, "consola", id, "imagen.iso"))).toBe(false);
    const ind = await leerIndice(id);
    const grande = ind.texturas.find((t) => t.ancho === 16)!;
    expect(grande.lugares).toEqual([{ archivo: "DATA/TEX.TM2", offset: 0 }]);
    expect(ind.texturas.find((t) => t.ancho === 4)!.lugares[0]!.archivo).toBe("DATA/PACK.AFS");
    // El mismo sonido suelto y dentro del AFS es una sola pieza con dos lugares.
    expect(ind.sonidos[0]!.lugares.map((l) => l.archivo).sort()).toEqual(["DATA/PACK.AFS", "SOUND/BGM.VAG"]);
    expect(existsSync(archivoConsola(id, grande.vista))).toBe(true);
    expect((await listaConsola()).map((j) => j.id)).toEqual([id]);
  });

  it("pone tu imagen (de otro tamaño) y tu audio (más largo) en todos sus lugares, sin tocar el disco", async () => {
    const ind = await leerIndice(id);
    const tex = ind.texturas.find((t) => t.ancho === 16)!;
    const son = ind.sonidos[0]!;
    const img = path.join(datos, "mia.jpg");
    const aud = path.join(datos, "mio.mp3");
    await ffmpeg(["-v", "error", "-f", "lavfi", "-i", "testsrc=size=320x200", "-frames:v", "1", img]);
    await ffmpeg(["-v", "error", "-f", "lavfi", "-i", "sine=frequency=660:duration=4", aud]);
    const discoAntes = await fs.readFile(path.join(datos, "consola", id, "disco", "DATA", "PACK.AFS"));

    expect(await ponerPieza(id, tex.id, img)).toMatch(/^cambios\/t\d+\.png$/);
    expect(await ponerPieza(id, son.id, aud)).toMatch(/^cambios\/s\d+\.wav$/);

    const mod = path.join(datos, "consola", id, "mod");
    for (const r of ["DATA/TEX.TM2", "DATA/PACK.AFS", "SOUND/BGM.VAG"]) {
      const original = await fs.readFile(path.join(datos, "consola", id, "disco", r));
      const cambiado = await fs.readFile(path.join(mod, r));
      expect(cambiado.length, r).toBe(original.length); // mismo tamaño: el juego lo sigue encontrando
      expect(cambiado.equals(original), r).toBe(false);
    }
    expect((await fs.readFile(path.join(datos, "consola", id, "disco", "DATA", "PACK.AFS"))).equals(discoAntes)).toBe(true);
    expect(Object.keys(await cambiosConsola(id)).sort()).toEqual([son.id, tex.id].sort());

    const zip = await fs.readFile(await zipCambios(id));
    expect(zip.subarray(0, 2).toString()).toBe("PK");
    for (const n of ["LEEME.txt", "DATA/TEX.TM2", "DATA/PACK.AFS", "SOUND/BGM.VAG"]) expect(zip.includes(Buffer.from(n)), n).toBe(true);
  });

  it("volver a la original deja todo como estaba (y no quedan archivos cambiados)", async () => {
    const ind = await leerIndice(id);
    for (const p of [...ind.texturas, ...ind.sonidos]) await quitarPieza(id, p.id);
    expect(await cambiosConsola(id)).toEqual({});
    const mod = path.join(datos, "consola", id, "mod");
    expect(await fs.readdir(mod).catch(() => [])).toEqual([]);
  });

  it("un archivo que no es un disco falla con un mensaje claro y el juego queda «fallido»", async () => {
    const malo = path.join(datos, "malo.iso");
    await fs.writeFile(malo, Buffer.alloc(4096, 7));
    const j = await crearJuegoConsola("malo.iso", malo);
    await expect(abrirJuegoConsola(j.id, { log, etapa: async () => {} })).rejects.toThrow(/PS2|disco/);
    expect((await leerMeta(j.id)).estado).toBe("fallido");
  });
});
