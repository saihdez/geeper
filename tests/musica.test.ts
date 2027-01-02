import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { alternarAleatorio, anterior, aplicarCambio, buscarCanciones, Cambio, COLA_VACIA, colaNueva, datosDelNombre, ES_ID_CANCION, ESTADO_VACIO, leerLetra, lineaActual, margenEq, minutos, ponerDespues, quitarDeCola, siguiente, type Cola } from "@/lib/musica";
import { lugaresSpotify } from "@/lib/spotify";
import { tonoDePixeles } from "@/components/musica-piezas";

const ids = ["a", "b", "c", "d"];
const azar = () => 0;

describe("la cola", () => {
  const c = colaNueva(COLA_VACIA, ids, "b");
  it("empieza por la elegida, avanza y termina", () => {
    expect(c.indice).toBe(1);
    const d = siguiente(siguiente(c)!)!;
    expect(d.ids[d.indice]).toBe("d");
    expect(siguiente(d)).toBeNull();
    expect(siguiente({ ...d, repetir: "todas" })!.indice).toBe(0);
  });
  it("«repetir una» repite sola, pero «siguiente» sí pasa", () => {
    const una: Cola = { ...c, repetir: "una" };
    expect(siguiente(una, true)!.indice).toBe(1);
    expect(siguiente(una)!.indice).toBe(2);
  });
  it("mezclar no corta la que suena ni pierde canciones, y se puede volver al orden", () => {
    const m = alternarAleatorio(c, azar);
    expect(m.ids[m.indice]).toBe("b");
    expect([...m.ids].sort()).toEqual(ids);
    const v = alternarAleatorio(m);
    expect(v.ids).toEqual(ids);
    expect(v.ids[v.indice]).toBe("b");
  });
  it("poner después y quitar respetan la que suena, también mezclada", () => {
    const m = alternarAleatorio(c, azar);
    for (const x of [c, m]) {
      const p = ponerDespues(x, "a");
      expect(p.ids[p.indice]).toBe("b");
      expect(p.ids[p.indice + 1]).toBe("a");
      expect(p.ids).toHaveLength(4);
      const q = quitarDeCola(p, "a");
      expect(q.ids[q.indice]).toBe("b");
      expect(q.ids).not.toContain("a");
      expect(quitarDeCola(p, "b")).toBe(p);
    }
    expect(ponerDespues(COLA_VACIA, "z")).toMatchObject({ ids: ["z"], indice: 0 });
  });
  it("la anterior de la primera se queda, salvo al repetir todas", () => {
    const p = colaNueva(COLA_VACIA, ids, "a");
    expect(anterior(p)).toBe(p);
    expect(anterior({ ...p, repetir: "todas" }).indice).toBe(3);
  });
});

describe("letra", () => {
  it("lee tiempos, varias marcas por línea y el desfase", () => {
    const l = leerLetra("\uFEFF[ar:Ana]\r\n[offset:500]\r\n[00:10.50][00:30]Hola\r\n[00:20:00]<00:20.10>Mundo");
    expect(l.conTiempo).toBe(true);
    expect(l.lineas).toEqual([{ t: 10, texto: "Hola" }, { t: 19.5, texto: "Mundo" }, { t: 29.5, texto: "Hola" }]);
    expect(lineaActual(l, 1)).toBe(-1);
    expect(lineaActual(l, 21)).toBe(1);
    expect(lineaActual(l, 99)).toBe(2);
  });
  it("una letra sin tiempos se muestra entera", () => {
    const l = leerLetra("[ti:Algo]\nUna\n\nDos");
    expect(l).toEqual({ conTiempo: false, lineas: ["Una", "", "Dos"].map((texto) => ({ t: 0, texto })) });
    expect(lineaActual(l, 50)).toBe(-1);
  });
});

it("listas y favoritas", () => {
  const id = "a1b2c3d4e5f6";
  let e = aplicarCambio(ESTADO_VACIO, { tipo: "crearLista", nombre: "Fiesta", canciones: ["libre:x", "libre:x"] }, id);
  e = aplicarCambio(e, { tipo: "agregar", lista: id, cancion: "libre:y" }, "");
  e = aplicarCambio(e, { tipo: "quitar", lista: id, cancion: "libre:x" }, "");
  e = aplicarCambio(e, { tipo: "favorita", cancion: "libre:y", si: true }, "");
  for (let i = 0; i < 20; i++) e = aplicarCambio(e, { tipo: "sono", cancion: `libre:${i % 15}` }, "");
  expect(e).toMatchObject({ favoritas: ["libre:y"], listas: [{ nombre: "Fiesta", canciones: ["libre:y"] }] });
  expect(e.recientes).toHaveLength(12);
  expect(e.recientes[0]).toBe("libre:4");
  expect(() => aplicarCambio(e, { tipo: "borrarLista", lista: id }, "")).not.toThrow();
  expect(() => aplicarCambio(ESTADO_VACIO, { tipo: "agregar", lista: id, cancion: "libre:y" }, "")).toThrow();
});

it("nunca acepta una ruta como canción", () => {
  for (const mala of ["pc:../../etc/passwd", "/etc/passwd", "libre:../x", "pc:", "ia:x"]) {
    expect(ES_ID_CANCION.test(mala)).toBe(false);
    expect(Cambio.safeParse({ tipo: "favorita", cancion: mala, si: true }).success).toBe(false);
  }
});

it("busca sin acentos y en cualquier orden", () => {
  const l = [{ titulo: "Canción de cuna", artista: "José", album: "" }, { titulo: "Otra", artista: "", album: "" }];
  expect(buscarCanciones(l, "jose CANCION")).toEqual([l[0]]);
  expect(buscarCanciones(l, " ")).toHaveLength(2);
});

it("nombres, minutos, ecualizador y color", () => {
  expect(datosDelNombre("03 - Ana - Mi_tema.mp3")).toEqual({ artista: "Ana", titulo: "Mi tema" });
  expect(datosDelNombre("1999.mp3")).toEqual({ artista: "", titulo: "1999" });
  expect([minutos(0), minutos(59.6), minutos(125), minutos(NaN)]).toEqual(["0:00", "1:00", "2:05", "0:00"]);
  expect(margenEq([0, -3])).toBe(1);
  expect(margenEq([6, 0])).toBeCloseTo(0.501, 2);
  expect(tonoDePixeles([250, 10, 10, 255])).toBeLessThan(20);
  expect(tonoDePixeles([90, 90, 90, 255])).toBeNull();
});

it("Spotify se busca donde lo instala cada sistema", () => {
  expect(lugaresSpotify("mac", "/Users/ana", "")[0]).toBe("/Applications/Spotify.app");
  expect(lugaresSpotify("windows", "", "C:\\Users\\ana\\AppData\\Local")[0]).toBe("C:\\Users\\ana\\AppData\\Roaming\\Spotify\\Spotify.exe");
  expect(lugaresSpotify("wsl", "", "/mnt/c/Users/ana/AppData/Local")[0]).toBe("/mnt/c/Users/ana/AppData/Roaming/Spotify/Spotify.exe");
});

describe("el servidor", () => {
  const raiz = fs.mkdtempSync(path.join(fs.realpathSync(os.homedir()), "geeper-prueba-musica-"));
  const antes = process.env.GEEPER_DATA;
  const datos = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-musica-"));
  beforeAll(() => {
    process.env.GEEPER_DATA = datos;
    // Un WAV mudo de un segundo.
    const n = 8000, b = Buffer.alloc(44 + n * 2);
    b.write("RIFF", 0); b.writeUInt32LE(36 + n * 2, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
    b.writeUInt32LE(n, 24); b.writeUInt32LE(n * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write("data", 36); b.writeUInt32LE(n * 2, 40);
    fs.mkdirSync(path.join(raiz, "Disco", ".oculta"), { recursive: true });
    fs.writeFileSync(path.join(raiz, "Disco", "01 - Ana - Mar.wav"), b);
    fs.writeFileSync(path.join(raiz, "Disco", "01 - Ana - Mar.lrc"), "[00:00.20]Olas");
    fs.writeFileSync(path.join(raiz, "Disco", ".oculta", "no.wav"), b);
    fs.writeFileSync(path.join(raiz, "Disco", "nota.txt"), "no es música");
  });
  afterAll(() => {
    if (antes === undefined) delete process.env.GEEPER_DATA; else process.env.GEEPER_DATA = antes;
    for (const d of [raiz, datos]) fs.rmSync(d, { recursive: true, force: true });
  });
  it("lee las canciones de la carpeta, las sirve por partes, encuentra su letra y no cambia nada", async () => {
    const { cambiar, datosDeMusica, servirCancion, letraDe, usarEnVideo } = await import("@/servicios/musica");
    await cambiar({ tipo: "agregarCarpeta", ruta: raiz });
    const d = await datosDeMusica();
    const pc = d.canciones.filter((c) => c.origen === "pc");
    expect(pc).toHaveLength(1);
    expect(pc[0]).toMatchObject({ titulo: "Mar", artista: "Ana", album: "Disco" });
    expect(d.canciones.filter((c) => c.origen === "libre").length).toBeGreaterThan(20);
    expect(JSON.stringify(d)).not.toContain(raiz);
    const r = await servirCancion(new Request("http://localhost/x", { headers: { range: "bytes=0-3" } }), pc[0]!.id);
    expect([r.status, r.headers.get("content-range"), await r.text()]).toEqual([206, "bytes 0-3/16044", "RIFF"]);
    expect((await servirCancion(new Request("http://localhost/x"), `pc:${"0".repeat(20)}`)).status).toBe(404);
    expect((await servirCancion(new Request("http://localhost/x"), "pc:../x")).status).toBe(404);
    expect(await letraDe(pc[0]!.id)).toEqual({ conTiempo: true, lineas: [{ t: 0.2, texto: "Olas" }] });
    await expect(usarEnVideo(pc[0]!.id, "nadie")).rejects.toThrow();
    await cambiar({ tipo: "quitarCarpeta", carpeta: d.carpetas[0]!.id });
    expect((await datosDeMusica()).canciones.some((c) => c.origen === "pc")).toBe(false);
    expect((await servirCancion(new Request("http://localhost/x"), pc[0]!.id)).status).toBe(404);
    expect(fs.readdirSync(path.join(raiz, "Disco")).sort()).toEqual([".oculta", "01 - Ana - Mar.lrc", "01 - Ana - Mar.wav", "nota.txt"]);
  });
  it("dos cambios a la vez no se pisan, y un archivo dañado no se borra", async () => {
    const { cambiar, datosDeMusica } = await import("@/servicios/musica");
    await Promise.all(["a", "b", "c"].map((x) => cambiar({ tipo: "favorita", cancion: `libre:${x}`, si: true })));
    expect((await datosDeMusica()).favoritas).toHaveLength(3);
    const f = path.join(datos, "_musica", "estado.json");
    fs.writeFileSync(f, "{roto");
    await expect(cambiar({ tipo: "favorita", cancion: "libre:z", si: true })).rejects.toThrow("dañado");
    expect(fs.readFileSync(f, "utf8")).toBe("{roto");
  });
});
