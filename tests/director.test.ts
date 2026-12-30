/** «Tu grabación, editada sola»: tomas repetidas, textos grandes, ritmo y lo que aprende de las correcciones. */
import { describe, expect, it } from "vitest";
import { cajaTexto } from "@/lib/compilador";
import { metricas } from "@/lib/formatos";
import { elegirDestacados } from "@/lib/destacados";
import { dirigir, hechoDe, partesQueSobran, pausasConSonido } from "@/lib/director";
import { validarProyecto, type Proyecto } from "@/lib/esquema";
import { duracionEscenas } from "@/lib/linea";
import { leerCortes, medir, ritmoDe } from "@/lib/ritmo-grabacion";
import { detectarTomas, palabrasEnLinea, quitarTomas } from "@/lib/tomas";
import { recomendar } from "@/lib/recomendaciones";
import { proyectoDePrueba } from "./fixtures";

/** Palabras de 0,3 s cada 0,35 s; «|» es una pausa de 1 s. */
function decir(texto: string) {
  let t = 0;
  return texto.split(" ").flatMap((w) => {
    if (w === "|") { t += 1; return []; }
    const p = { texto: w, inicio: t, fin: t + 0.3 };
    t += 0.35;
    return [p];
  });
}
const tomas = (texto: string) => detectarTomas(decir(texto)).map((t) => [t.texto, t.segura]);
const enLinea = (texto: string) => decir(texto).map((w, i) => ({ ...w, escena: "e01", i }));
const destacar = (texto: string, cada = 0) => elegirDestacados(enLinea(texto), { cada, desde: 0, hasta: 99 }).map((d) => d.texto);

/** Una grabación: el video y la voz salen del mismo archivo, una escena por frase dada. */
function grabacion(...frases: string[]): Proyecto {
  const p = proyectoDePrueba();
  const [visual, voz] = p.pistas;
  p.escenas = {};
  visual!.clips = [];
  voz!.clips = [];
  let t = 0;
  frases.forEach((f, k) => {
    const id = `e0${k + 1}`;
    const palabras = decir(f).map((w) => ({ ...w, inicio: w.inicio + t, fin: w.fin + t }));
    const rango = { inicio: t, duracion: palabras.at(-1)!.fin - t + 0.05 };
    p.escenas[id] = { id, texto: f, palabras, correcciones: [], recortes: [] };
    voz!.clips.push({ id: `voz-${id}`, asset: "voz", escena: id, rango });
    visual!.clips.push({ id: `vis-${id}`, asset: "voz-video", escena: id, rango, sincro: "voz" });
    t += rango.duracion;
  });
  const { voz: audio, "clip-01": video } = p.assets;
  p.assets = { voz: { ...audio!, duracion: t, source: "archivo" }, "voz-video": { ...video!, id: "voz-video", duracion: t } };
  return validarProyecto(p);
}
const seOye = (p: Proyecto) => palabrasEnLinea(p).map((w) => w.texto).join(" ");
const opciones = { ritmo: "agil", sin: [], db: [], idioma: "es" } as const;

describe("tomas repetidas", () => {
  it("quita la que quedó a medias y la que se repite entera", () => {
    expect(tomas("Vas a. Vas a ir a la tienda.")).toEqual([["Vas a.", true]]);
    expect(tomas("Hoy te quiero con… Hoy te quiero contar algo.")).toEqual([["Hoy te quiero con…", true]]);
    expect(tomas("Bas a abrir | Vas a abrir la caja.")).toEqual([["Bas a abrir", true]]);
    expect(tomas("Este plan incluye envío gratis. Este plan incluye el envío gratis siempre.")).toEqual([["Este plan incluye envío gratis.", true]]);
  });

  it("de una frase larga quita sólo el final que se repite", () => {
    expect(tomas("Hola a todos, hoy te quiero contar. Hoy te quiero contar cómo vender más.")).toEqual([["hoy te quiero contar.", true]]);
  });

  it("si dice algo distinto, no la quita: la ofrece", () => {
    expect(tomas("El primer plan cuesta diez dólares. El segundo plan cuesta veinte dólares.")).toEqual([["El primer plan cuesta diez dólares.", false]]);
    expect(tomas("Esto te sirve mucho hoy. Esto no te sirve mucho hoy.")).toEqual([["Esto te sirve mucho hoy.", false]]);
    expect(tomas("Si quieres vender más, escríbeme. Si quieres vender menos, no hagas nada.")[0]![1]).toBe(false);
  });

  it("lo que no se parece, lo corto dicho a propósito y lo lejano no cuentan", () => {
    expect(tomas("Es gratis. Es muy fácil de usar. Lo pruebas hoy.")).toEqual([]);
    expect(tomas("Abre la caja con cuidado. | | | | | | | | | | | Abre la caja con cuidado.")).toEqual([]);
  });

  it("corta entre escenas y quita entera la que se queda sin palabras", () => {
    const p = grabacion("Hola a todos. Vamos a…", "Vamos a.", "Vamos a abrir la caja.");
    const w = palabrasEnLinea(p);
    const eds = quitarTomas(p, w, detectarTomas(w));
    expect(eds.map((e) => e.tipo)).toEqual(["recortarPalabras", "quitarEscena"]);
    expect(seOye(dirigir(p, opciones).p)).toBe("Hola a todos. Vamos a abrir la caja.");
  });
});

describe("textos grandes", () => {
  it("cifras, preguntas, nombres y la idea clave, tal como se dijeron", () => {
    expect(destacar("Hay tres pasos para lograrlo.")).toEqual(["3 pasos"]);
    expect(destacar("Baja el cincuenta por ciento hoy.")).toEqual(["50 %"]);
    expect(destacar("Cuesta 20 dólares al mes.")).toEqual(["20 dólares"]);
    expect(destacar("Tiene diez mil clientes felices.")).toEqual(["10 mil clientes"]);
    expect(destacar("Dime, ¿cuánto vendes al mes? Piénsalo.")).toEqual(["¿Cuánto vendes al mes?"]);
    expect(destacar("La clave es responder rápido. Nada más.")).toEqual(["Responder rápido"]);
    expect(destacar("Lo hicimos con Booka Pro ayer.")).toEqual(["Booka Pro"]);
  });

  it("no pone lo que no dice nada ni lo que se oyó mal", () => {
    expect(destacar("Nos vemos a las 3 de la tarde. Una vez más.")).toEqual([]);
    const dudosa = enLinea("Hay tres pasos.").map((w) => ({ ...w, confianza: 0.4 }));
    expect(elegirDestacados(dudosa, { cada: 0, desde: 0, hasta: 99 })).toEqual([]);
  });

  it("no los amontona: gana el más importante", () => {
    expect(destacar("Con Booka tienes tres pasos fáciles.", 5)).toEqual(["3 pasos"]);
  });
});

describe("dirigir", () => {
  it("quita pausas y muletillas, alterna el acercamiento y cuenta lo que hizo", () => {
    const p = grabacion("Hola eh a todos. | |", "Hay tres pasos para esto.", "Nos vemos pronto amigos.");
    const { p: q, hecho } = dirigir(p, opciones);
    expect(seOye(q)).toBe("Hola a todos. Hay tres pasos para esto. Nos vemos pronto amigos.");
    expect(hecho.segundos).toBeCloseTo(duracionEscenas(p) - duracionEscenas(q));
    expect(hecho.segundos).toBeGreaterThan(0.3);
    expect(q.pistas[0]!.clips.map((c) => !!c.movimiento)).toEqual([false, true, false]);
    expect(q.textos.map((t) => t.texto)).toEqual(["3 pasos"]);
    expect(p.textos).toEqual([]);
  });

  it("no corta una pausa donde suena algo que no entendió", () => {
    const w = [{ inicio: 0, fin: 2 }, { inicio: 6, fin: 8 }];
    expect(pausasConSonido(w, [-20, -20, -22, -21, -22, -21, -20, -20])).toEqual([{ inicio: 2, fin: 6 }]);
    expect(pausasConSonido(w, [-20, -20, -60, -60, -60, -60, -20, -20])).toEqual([]);
    const p = grabacion("Hola a todos. | | | Seguimos con esto.");
    const callado = dirigir(p, { ...opciones, db: [-20, -60, -60, -60, -20, -20] });
    const suena = dirigir(p, { ...opciones, db: [-20, -20, -20, -20, -20, -20] });
    expect(callado.hecho.segundos).toBeGreaterThan(2);
    expect(suena.hecho).toMatchObject({ segundos: 0, sinEntender: [expect.any(Number)] });
  });

  it("lo apagado no se pone, y en otro idioma no hay textos grandes", () => {
    const p = grabacion("Hay tres pasos.", "Hay cinco trucos.");
    const sin = dirigir(p, { ...opciones, sin: ["destacados", "acercamientos"] });
    expect(sin.hecho).toMatchObject({ destacados: 0, acercamientos: 0 });
    expect(dirigir(p, { ...opciones, idioma: "en" }).p.textos).toEqual([]);
  });

  it("aprende: lo que se quitó en dos de los últimos videos viene apagado", () => {
    const { p, hecho } = dirigir(grabacion("Hay tres pasos.", "Hay cinco trucos."), opciones);
    const editado = { ...p, origen: { director: hecho } };
    expect(hechoDe(editado)).toEqual(hecho);
    const quitado = { ...editado, textos: [] };
    expect(partesQueSobran([editado, quitado])).toEqual([]);
    expect(partesQueSobran([quitado, editado, quitado])).toEqual(["destacados"]);
    expect(partesQueSobran([proyectoDePrueba(), proyectoDePrueba()])).toEqual([]);
  });
});

describe("el ritmo de un video que gusta", () => {
  it("lo saca de lo que dura cada toma o, sin cortes, de las pausas", () => {
    expect(leerCortes("[showinfo] n:0 pts:1 pts_time:2.5 x\n n:1 pts_time: 5 y")).toEqual([2.5, 5]);
    const cada = (s: number) => Array.from({ length: Math.floor(60 / s) }, (_, i) => i * s);
    expect(ritmoDe(medir(cada(2), 0, 60))).toBe("rapido");
    expect(ritmoDe(medir(cada(5), 0, 60))).toBe("agil");
    expect(ritmoDe(medir(cada(10), 0, 60))).toBe("tranquilo");
    expect(ritmoDe(medir([], 20, 60))).toBe("tranquilo");
    expect(ritmoDe(medir([], 0, 60))).toBe("agil");
  });
});

it("un título de una palabra corta cabe en su caja (en mayúsculas ocupa más)", () => {
  const texto = { id: "gancho", texto: "Prueba", inicio: 0, duracion: 2, estilo: "titulo", posicion: "arriba" } as const;
  // 294 px medidos en el video, más el margen de los lados.
  expect(cajaTexto(texto as never, metricas("9:16"), 0).w).toBeGreaterThan(294 + 48);
});

describe("lo que propone el asistente", () => {
  const recs = (p: Proyecto) => recomendar({ p, versionActual: 1, render: null } as Parameters<typeof recomendar>[0]);

  it("quita con un clic lo que se repitió y pregunta por lo parecido", () => {
    const p = grabacion("Vas a… Vas a abrir la caja.", "El primer plan cuesta diez dólares. El segundo plan cuesta veinte dólares.");
    const r = recs(p);
    expect(r.find((x) => x.id === "tomas")?.ediciones).toEqual([{ tipo: "recortarPalabras", escena: "e01", desde: 0, hasta: 2 }]);
    expect(r.find((x) => x.id === "toma-e02-0")?.porque).toBe("Primero: «El primer plan cuesta diez dólares.» Después: «El segundo plan cuesta veinte dólares.»");
  });

  it("cuenta lo que hizo la edición y dónde sonó algo que no entendió", () => {
    const { p, hecho } = dirigir(grabacion("Hola eh a todos.", "Hay tres pasos."), opciones);
    const r = recs({ ...p, origen: { director: { ...hecho, sinEntender: [0.5] } } });
    expect(r.find((x) => x.id === "director")?.ir).toBe("#historial");
    expect(r.find((x) => x.id === "sin-entender")?.ir).toBe("#escena-e01");
    expect(recs(p).some((x) => x.id === "director")).toBe(false);
  });
});
