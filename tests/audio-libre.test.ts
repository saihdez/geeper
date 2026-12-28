import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  agregarEfectoLibre,
  animoDeCarpeta,
  animoSugerido,
  momentosSonidosSolos,
  musicaLibreActual,
  PISTA_SONIDOS_SOLOS,
  ponerMusicaLibre,
  ponerSonidosSolos,
  quitarMusica,
  quitarSonidosSolos,
  SIN_MUSICA,
  VOLUMEN_MUSICA,
  ANIMOS,
  efectosLibres,
  GRUPOS_EFECTO,
  musicaLibre,
  NOMBRES_EFECTO,
  PISTA_EFECTOS,
  rutaSonidoLibre,
  sonidoLibre,
  sonidosLibres,
  VOLUMEN_EFECTO,
  VOLUMEN_FONDO,
  DIR_AUDIO_LIBRE,
  LICENCIA_REAL,
  nombradosEnVideo,
  SONIDO_TEXTO,
  SONIDOS_CAMBIO,
} from "../src/lib/audio-libre";
import { PISTA_EFECTOS as PISTA_MOSS, VOLUMEN_EFECTO as VOLUMEN_MOSS } from "../src/servicios/efectos-sonido";
import { usoComercial } from "../src/lib/licencias";
import { LICENCIA_LIBRE } from "../src/lib/animos-musica";
import { elegirMusica } from "../src/lib/importador";
import { proyectoDePrueba } from "./fixtures";

describe("biblioteca de audio libre (audio-libre/)", () => {
  const sintetizados = () => efectosLibres().filter((s) => s.licencia === LICENCIA_LIBRE);
  const reales = () => efectosLibres().filter((s) => s.licencia === LICENCIA_REAL);

  it("trae las 24 pistas, los 88 efectos y los sonidos reales, con su archivo y su sha256", () => {
    const todos = sonidosLibres();
    expect(todos.filter((s) => s.tipo === "musica")).toHaveLength(24);
    expect(sintetizados()).toHaveLength(88);
    expect(new Set(todos.map((s) => s.id)).size).toBe(todos.length);
    // Los de la lista escrita a mano, ni uno más ni uno menos: si se cambia, hay que correr py/sonidos_reales.py.
    const lista = fs.readFileSync(path.join(DIR_AUDIO_LIBRE, "reales.tsv"), "utf8").split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split("\t"));
    expect(reales().map((s) => [s.nombre, s.grupo, s.en])).toEqual(lista.map((l) => [l[2], l[1], l[3]]));
    expect(fs.readdirSync(path.join(DIR_AUDIO_LIBRE, "reales")).filter((f) => f.endsWith(".ogg"))).toHaveLength(lista.length);
    for (const s of todos) {
      const datos = fs.readFileSync(rutaSonidoLibre(s));
      expect(createHash("sha256").update(datos).digest("hex"), s.archivo).toBe(s.sha256);
    }
  });

  it("cada efecto tiene nombre en español y un grupo que existe; cada pista, un ánimo conocido", () => {
    for (const e of efectosLibres()) expect(Object.keys(GRUPOS_EFECTO), e.id).toContain(e.grupo);
    for (const g of Object.keys(GRUPOS_EFECTO)) expect(efectosLibres().some((e) => e.grupo === g), g).toBe(true);
    const nombres = efectosLibres().map((e) => e.nombre);
    expect(nombres.filter((n, i) => nombres.indexOf(n) !== i)).toEqual([]);
    for (const m of musicaLibre(null)) expect(Object.keys(ANIMOS), m.id).toContain(m.grupo);
    // Ningún nombre de sobra (de un efecto que ya no está).
    expect(Object.keys(NOMBRES_EFECTO).sort()).toEqual(sintetizados().map((e) => e.id).sort());
  });

  it("cada ánimo tiene música", () => {
    for (const a of Object.keys(ANIMOS)) expect(musicaLibre(a).length, a).toBeGreaterThan(0);
  });

  it("la licencia cuenta como uso comercial permitido en el QC", () => {
    expect(usoComercial(LICENCIA_LIBRE)).toBe("si");
    expect(usoComercial(LICENCIA_REAL)).toBe("si");
  });

  it("usa la misma pista y el mismo volumen que los efectos de MOSS", () => {
    expect(PISTA_EFECTOS).toBe(PISTA_MOSS);
    expect(VOLUMEN_EFECTO).toBe(VOLUMEN_MOSS);
  });
});

describe("animoDeCarpeta", () => {
  it("una carpeta normal no es música libre", () => {
    expect(animoDeCarpeta("/home/x/canciones")).toBeUndefined();
    expect(animoDeCarpeta(null)).toBeUndefined();
  });
  it("«libre:» es cualquier ánimo; acepta la clave o el nombre en español", () => {
    expect(animoDeCarpeta("libre:")).toBeNull();
    expect(animoDeCarpeta("libre:calm")).toBe("calm");
    expect(animoDeCarpeta("libre:Tranquila")).toBe("calm");
    expect(animoDeCarpeta("libre:épica")).toBe("cinematic");
  });
  it("un ánimo que no existe es un error que dice cuáles hay", () => {
    expect(() => animoDeCarpeta("libre:metal")).toThrow(/Alegre/);
  });
});

describe("agregarEfectoLibre", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-audio-libre-"));
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

  it("copia el efecto al proyecto y lo pone en la pista de efectos con licencia CC0", async () => {
    const p = proyectoDePrueba();
    const s = sonidoLibre("whoosh-fast")!;
    const nuevo = await agregarEfectoLibre(tmp, p, s, 2.5);
    const a = nuevo.assets["libre-whoosh-fast"]!;
    expect(a.licencia).toBe(LICENCIA_LIBRE);
    expect(a.hash).toBe(s.sha256);
    expect(fs.existsSync(path.join(tmp, a.ruta))).toBe(true);
    const clip = nuevo.pistas.find((x) => x.id === PISTA_EFECTOS)!.clips[0]!;
    expect(clip).toMatchObject({ asset: "libre-whoosh-fast", inicio: 2.5, volumen: VOLUMEN_EFECTO });
  });

  it("un ambiente se repite hasta durar lo pedido, y uno puntual se corta; repetir el pedido usa el mismo archivo", async () => {
    let p = await agregarEfectoLibre(tmp, proyectoDePrueba(), sonidoLibre("r-rain-street")!, 0, 30);
    p = await agregarEfectoLibre(tmp, p, sonidoLibre("r-cow-moo")!, 1, 1.5);
    const [lluvia, vaca] = p.pistas.find((x) => x.id === PISTA_EFECTOS)!.clips;
    expect(lluvia!.rango.duracion).toBeCloseTo(30, 1);
    expect(lluvia!.volumen).toBe(VOLUMEN_FONDO);
    expect(vaca!.rango.duracion).toBeCloseTo(1.5, 1);
    expect(p.assets["libre-r-rain-street-30000"]!.licencia).toBe(LICENCIA_REAL);
    const otra = await agregarEfectoLibre(tmp, p, sonidoLibre("r-rain-street")!, 2, 30);
    expect(Object.keys(otra.assets)).toEqual(Object.keys(p.assets));
  });
});

describe("elegirMusica con música libre", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-musica-libre-"));
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

  it("toma una pista del ánimo pedido, siempre la misma para el proyecto, con licencia CC0", async () => {
    fs.mkdirSync(path.join(tmp, "assets"), { recursive: true });
    const ctx = { dir: tmp, log: () => {} };
    const musica = { volumen: 0.15, ducking: true, carpeta: "libre:tranquila", licencia: "da igual" };
    const a = (await elegirMusica(ctx, "proyecto-1", musica))!;
    const b = (await elegirMusica(ctx, "proyecto-1", musica))!;
    expect(a.licencia).toBe(LICENCIA_LIBRE);
    expect(a.ruta).toBe("assets/musica.ogg");
    expect(a.hash).toBe(b.hash);
    expect(musicaLibre("calm").map((s) => s.sha256)).toContain(a.hash);
  });
});

describe("animoSugerido", () => {
  it("elige el ánimo por palabras del tema, sin importar acentos", () => {
    expect(animoSugerido("Los misterios sin resolver del Titanic")).toBe("dramatic");
    expect(animoSugerido("Cómo invertir tu dinero en 2027")).toBe("corporate");
    expect(animoSugerido("Meditación para dormir mejor")).toBe("calm");
    expect(animoSugerido("Lo que se sabe de GTA VI")).toBe("cinematic");
    expect(animoSugerido("Recetas fáciles con huevo")).toBe("upbeat");
  });
});

describe("elegirMusica cuando el estilo no trae música", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-musica-sola-"));
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const ctx = { dir: tmp, log: () => {} };
  fs.mkdirSync(path.join(tmp, "assets"), { recursive: true });

  it("sin carpeta, o con una carpeta que no existe, usa música libre del ánimo del tema", async () => {
    for (const carpeta of [null, path.join(tmp, "no-existe")]) {
      const a = (await elegirMusica(ctx, "p-2", { volumen: 0.12, ducking: true, carpeta, licencia: "sin música" }, "El misterio del triángulo de las Bermudas"))!;
      expect(a.licencia).toBe(LICENCIA_LIBRE);
      expect(musicaLibre("dramatic").map((s) => s.sha256)).toContain(a.hash);
    }
  });

  it("«ninguna» respeta que el estilo no lleve música", async () => {
    expect(await elegirMusica(ctx, "p-2", { volumen: 0.12, ducking: true, carpeta: SIN_MUSICA, licencia: "sin música" }, "x")).toBeNull();
  });
});

describe("cambiar la música del proyecto", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-poner-musica-"));
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

  it("pone una canción libre, conserva el volumen y borra los pulsos de la anterior; quitarla deja el video sin música", async () => {
    const base = proyectoDePrueba();
    base.marcadores.push({ id: "pulso-1", tiempo: 1, nombre: "pulso", tipo: "pulso" }, { id: "n1", tiempo: 2, nombre: "nota", tipo: "nota" });
    const s = sonidoLibre("still-water")!;
    const p = await ponerMusicaLibre(tmp, base, s);
    expect(musicaLibreActual(p)?.id).toBe("still-water");
    expect(p.pistas.find((x) => x.id === "musica")!.clips).toHaveLength(1);
    expect(p.pistas.find((x) => x.id === "musica")!.clips[0]!.volumen).toBe(VOLUMEN_MUSICA);
    const otra = await ponerMusicaLibre(tmp, { ...p, marcadores: [...p.marcadores, { id: "pulso-2", tiempo: 3, nombre: "pulso", tipo: "pulso" }] }, sonidoLibre("dark-pulse")!);
    expect(musicaLibreActual(otra)?.id).toBe("dark-pulse");
    expect(otra.marcadores.map((m) => m.id)).toEqual(["n1"]);
    const sin = quitarMusica(otra);
    expect(sin.pistas.some((x) => x.id === "musica")).toBe(false);
    expect(sin.assets.musica).toBeUndefined();
    await expect(ponerMusicaLibre(tmp, base, sonidoLibre("pop-small")!)).rejects.toThrow(/efecto/);
  });
});

describe("Poner sonidos solos", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-sonidos-solos-"));
  afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }));

  it("un whoosh antes de cada cambio de escena y un pop en cada texto, sin dos a menos de medio segundo", () => {
    const p = proyectoDePrueba();
    p.textos.push({ id: "t1", texto: "Hola", inicio: 1, duracion: 2, estilo: "titulo", posicion: "arriba" });
    p.textos.push({ id: "t2", texto: "Pegado", inicio: 3.2, duracion: 2, estilo: "rotulo", posicion: "arriba" });
    const m = momentosSonidosSolos(p, { nombrados: false });
    // Escenas de 3 s desde 0,3: cambios en 3,3 y 6,3. Lo más fuerte de cada barrido cae en el corte; el pop de 3,2 se pisa con el primero.
    expect(m.map((x) => x.id)).toEqual([SONIDO_TEXTO.id, SONIDOS_CAMBIO[0], SONIDOS_CAMBIO[1]]);
    expect(m.map((x) => Number((x.inicio + (x.id === SONIDO_TEXTO.id ? 0 : sonidoLibre(x.id)!.pico!)).toFixed(2)))).toEqual([1, 3.3, 6.3]);
    for (const id of [...SONIDOS_CAMBIO, SONIDO_TEXTO.id]) expect(sonidoLibre(id)?.pico, id).toBeDefined();
  });

  it("lo que nombra la voz suena cuando se dice; en otro idioma, no", async () => {
    const p = proyectoDePrueba();
    const escena = Object.values(p.escenas)[1]!;
    escena.palabras[0]!.texto = "Lluvia,";
    const [n, ...resto] = nombradosEnVideo(p);
    expect(resto).toEqual([]);
    expect(n).toMatchObject({ id: "r-rain-street", dicho: "lluvia" });
    const m = momentosSonidosSolos(p).find((x) => x.id === "r-rain-street")!;
    expect(m.inicio).toBeCloseTo(n!.inicio, 3);
    expect(m.segundos).toBeGreaterThanOrEqual(3);
    expect(momentosSonidosSolos(p, { nombrados: [] }).some((x) => x.id === "r-rain-street")).toBe(false);
    const r = await ponerSonidosSolos(tmp, p);
    expect(r.p.pistas.find((x) => x.id === PISTA_SONIDOS_SOLOS)!.clips.some((c) => c.asset.startsWith("libre-r-rain-street-"))).toBe(true);
    p.voz.idioma = "en";
    expect(nombradosEnVideo(p)).toEqual([]);
  });

  it("los pone en su propia pista, volver a ponerlos no los duplica y quitarlos no toca los elegidos a mano", async () => {
    let p = await agregarEfectoLibre(tmp, proyectoDePrueba(), sonidoLibre("boom")!, 1);
    const r = await ponerSonidosSolos(tmp, p);
    expect(r.puestos).toBe(2);
    const otra = await ponerSonidosSolos(tmp, r.p);
    expect(otra.p.pistas.find((x) => x.id === PISTA_SONIDOS_SOLOS)!.clips).toHaveLength(2);
    p = quitarSonidosSolos(otra.p);
    expect(p.pistas.some((x) => x.id === PISTA_SONIDOS_SOLOS)).toBe(false);
    expect(p.pistas.find((x) => x.id === PISTA_EFECTOS)!.clips).toHaveLength(1);
  });
});
