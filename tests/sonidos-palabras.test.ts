import { describe, expect, it } from "vitest";
import { efectosLibres, sonidoLibre } from "../src/lib/audio-libre";
import { SONIDOS_JUEGO } from "../src/lib/juegos-texto";
import { buscarSonidos, normalizarSonido, SEPARACION_NOMBRADOS, sonidosNombrados } from "../src/lib/sonidos-palabras";

const primero = (q: string) => buscarSonidos(efectosLibres(), q)[0]?.nombre;
const dichas = (frase: string, cada = 1) => frase.split(" ").map((texto, i) => ({ texto, inicio: i * cada }));
const nombra = (frase: string, cada?: number) => sonidosNombrados(dichas(frase, cada), efectosLibres());

describe("buscar un sonido con palabras", () => {
  it("encuentra lo que se pide, con tildes o sin ellas, en plural y con frases", () => {
    expect(primero("perros")).toBe("Perro que ladra");
    expect(primero("PÁJARO")).toBe("Pájaro que canta");
    expect(primero("una puerta vieja que rechina")).toBe("Puerta que rechina");
    expect(primero("lluvia en la ventana")).toBe("Lluvia en la ventana");
    expect(primero("sonido de aplausos")).toMatch(/plauso/);
    expect(primero("rain on a window")).toBe("Lluvia en la ventana");
  });
  it("si no hay, no inventa: ni una palabra suelta ni algo sin palabras", () => {
    expect(buscarSonidos(efectosLibres(), "xilofón submarino marciano")).toEqual([]);
    expect(buscarSonidos(efectosLibres(), "el de la")).toEqual([]);
    expect(buscarSonidos(efectosLibres(), "  ")).toEqual([]);
  });
});

describe("lo que nombra la voz", () => {
  it("reconoce la palabra o la frase, con su puntuación, y la dice como se oyó", () => {
    expect(nombra("Afuera, ¡Relámpago! y nada")).toEqual([{ id: "r-thunder-crack", dicho: "relámpago", inicio: 1 }]);
    expect(nombra("con una máquina de escribir vieja")[0]).toMatchObject({ id: "r-typewriter-key", dicho: "máquina de escribir" });
  });
  it("cada sonido una vez y sin amontonarse", () => {
    const n = nombra("perro gato vaca perro oveja gallo", 2);
    expect(n.map((x) => x.id)).toEqual(["r-dog-bark", "r-sheep-bleat"]);
    for (let i = 1; i < n.length; i++) expect(n[i]!.inicio - n[i - 1]!.inicio).toBeGreaterThanOrEqual(SEPARACION_NOMBRADOS);
    expect(new Set(n.map((x) => x.id)).size).toBe(n.length);
  });
  it("no salta con palabras parecidas ni con frases hechas", () => {
    expect(nombra("abrimos las puertas del negocio y marcamos la diferencia en el mercado")).toEqual([]);
  });
  it("ninguna frase apunta a dos sonidos y todas están normalizadas", () => {
    const frases = efectosLibres().flatMap((s) => s.oye);
    expect(new Set(frases).size).toBe(frases.length);
    for (const f of frases) expect(normalizarSonido(f)).toBe(f);
  });
});

it("los sonidos de los juegos existen todos", () => {
  for (const [clave, id] of Object.entries(SONIDOS_JUEGO)) expect(sonidoLibre(id), clave).toBeDefined();
});
