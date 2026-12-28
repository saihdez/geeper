import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { agregarEfectoLibre, musicaLibre, nombradosEnVideo, PISTA_EFECTOS, ponerMusicaLibre, sonidoLibre } from "../src/lib/audio-libre";
import { PISTA_AUTO, seguirSonidos } from "../src/lib/diseno-sonido";
import { duracionEscenas } from "../src/lib/linea-escenas";
import { mezclar } from "../src/lib/mezcla";
import { medirSonoridad } from "../src/lib/qc";
import { FFMPEG } from "../src/lib/rutas";
import { familiaDe, ponerSonidosSolos, quitarSonidosSolos, sonidosDeSobra, sonidosPara } from "../src/lib/sonidos-auto";
import { proyectoDePrueba } from "./fixtures";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-sonidos-auto-"));
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

const conTextos = () => {
  const p = proyectoDePrueba();
  p.textos.push({ id: "t1", texto: "Hola", inicio: 1, duracion: 2, estilo: "titulo", posicion: "arriba" });
  p.textos.push({ id: "t2", texto: "Otro", inicio: 5, duracion: 1, estilo: "rotulo", posicion: "arriba" });
  return p;
};

describe("qué suena solo en un video", () => {
  it("todos los sonidos de cada familia existen, con su momento más fuerte medido", () => {
    for (const tema of ["una boda", "marketing para tu empresa", "un perro gracioso", "misterios del Titanic"]) {
      const f = familiaDe({ ...proyectoDePrueba(), tema, nombre: "" });
      for (const id of [...f.cambio, ...f.texto]) expect(sonidoLibre(id)?.pico, id).toBeDefined();
    }
  });

  it("cada texto suena cuando se ve llegar, y dos seguidos no usan el mismo", () => {
    const m = sonidosPara(conTextos(), { cambios: false, nombrados: false });
    expect(m).toHaveLength(2);
    expect(m.map((x) => Number((x.inicio + x.sonido.pico!).toFixed(2)))).toEqual([1.07, 5.07]);
    expect(m[0]!.sonido.id).not.toBe(m[1]!.sonido.id);
  });

  it("la nota final va en el tono de la canción, y sin canción conocida no hay nota", async () => {
    for (const s of musicaLibre(null).filter((x) => x.id !== "good-morning-energy")) {
      const p = await ponerMusicaLibre(tmp, proyectoDePrueba(), s);
      const nota = sonidosPara(p, { cambios: false, nombrados: false, tarjeta: 2.8 }).find((x) => x.clase === "cierre");
      expect(nota?.sonido.id, s.id).toMatch(/^nota-/);
      expect(fs.existsSync(path.join("audio-libre", nota!.sonido.archivo))).toBe(true);
      expect(nota!.inicio).toBeGreaterThanOrEqual(duracionEscenas(p));
    }
    expect(sonidosPara(proyectoDePrueba(), { cambios: false, nombrados: false, tarjeta: 2.8 })).toEqual([]);
  });

  it("lo que nombra la voz suena cuando se dice; en otro idioma, no", () => {
    const p = proyectoDePrueba();
    Object.values(p.escenas)[1]!.palabras[0]!.texto = "Lluvia,";
    const [n, ...resto] = nombradosEnVideo(p);
    expect(resto).toEqual([]);
    expect(n).toMatchObject({ id: "r-rain-street", dicho: "lluvia" });
    const m = sonidosPara(p).find((x) => x.sonido.id === "r-rain-street")!;
    expect(m.inicio).toBeCloseTo(n!.inicio, 3);
    expect(m.segundos).toBeGreaterThanOrEqual(3);
    expect(m.ancla).toMatchObject({ a: "palabra", dicho: "Lluvia," });
    expect(sonidosPara(p, { nombrados: [] }).some((x) => x.sonido.id === "r-rain-street")).toBe(false);
    p.voz.idioma = "en";
    expect(nombradosEnVideo(p)).toEqual([]);
  });
});

describe("ponerlos y quitarlos", () => {
  it("van en su pista, no se duplican, siguen a su texto y quitarlos no toca los elegidos a mano", async () => {
    const p = await agregarEfectoLibre(tmp, conTextos(), sonidoLibre("boom")!, 1);
    const una = await ponerSonidosSolos(tmp, p);
    expect(una.puestos).toBeGreaterThanOrEqual(2);
    const otra = await ponerSonidosSolos(tmp, una.p);
    const clips = otra.p.pistas.find((x) => x.id === PISTA_AUTO)!.clips;
    expect(clips).toHaveLength(una.puestos);
    const movido = structuredClone(otra.p);
    movido.textos = movido.textos.filter((t) => t.id !== "t2").map((t) => ({ ...t, inicio: 2 }));
    const sigue = seguirSonidos(movido).pistas.find((x) => x.id === PISTA_AUTO)!.clips;
    expect(sigue).toHaveLength(clips.length - 1);
    expect(sigue.some((c) => Math.abs(c.inicio! - clips[0]!.inicio! - 1) < 0.002)).toBe(true);
    const sin = quitarSonidosSolos(otra.p);
    expect(sin.pistas.some((x) => x.id === PISTA_AUTO)).toBe(false);
    expect(sin.pistas.find((x) => x.id === PISTA_EFECTOS)!.clips).toHaveLength(1);
    expect(sonidosDeSobra([sin, sin, otra.p])).toBe(true);
    expect(sonidosDeSobra([sin, otra.p, otra.p])).toBe(false);
  });

  it("con una voz fuerte o una baja, el sonido queda a la misma distancia de ella", async () => {
    const p = conTextos();
    const total = duracionEscenas(p);
    const voz = p.assets[p.pistas.find((x) => x.id === "voz")!.clips[0]!.asset]!;
    const archivo = path.join(tmp, voz.ruta);
    fs.mkdirSync(path.dirname(archivo), { recursive: true });
    const distancias: number[] = [];
    for (const db of [2, -10]) {
      execFileSync(FFMPEG, ["-v", "error", "-y", "-f", "lavfi", "-i", `anoisesrc=c=pink:r=48000:d=${Math.ceil(total) + 1}:a=1`, "-af", `highpass=200,volume=${db}dB`, "-f", "wav", archivo]);
      const lufsVoz = Number((await medirSonoridad(archivo)).input_i);
      const r = await ponerSonidosSolos(tmp, p, { cambios: false, nombrados: false });
      const soloSonidos = structuredClone(r.p);
      const callada = path.join(tmp, "assets", "callada.wav");
      execFileSync(FFMPEG, ["-v", "error", "-y", "-f", "lavfi", "-i", `anullsrc=r=48000:d=${Math.ceil(total) + 1}`, "-f", "wav", callada]);
      soloSonidos.assets[voz.id] = { ...voz, ruta: "assets/callada.wav" };
      const mezcla = path.join(tmp, `mezcla${db}.wav`);
      await mezclar(soloSonidos, tmp, total, false, mezcla, () => undefined);
      // El pico y no la sonoridad: con sonidos tan sueltos, ésta descarta las colas según el nivel.
      distancias.push(lufsVoz - Number((await medirSonoridad(mezcla)).input_tp));
    }
    expect(Math.abs(distancias[0]! - distancias[1]!)).toBeLessThan(0.5);
    console.log(distancias);
  }, 60_000);
});
