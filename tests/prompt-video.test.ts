import { describe, expect, it } from "vitest";
import { ETIQUETAS_WAN, leerMejoras, mejorarPromptsVideo, pedidoMejora, revisarMejora, type EscenaParaMejorar } from "@/servicios/prompt-video";

const conImagen: EscenaParaMejorar = {
  base: "A barista in a green apron stands behind a wooden counter, shelves with coffee bags in the background",
  narracion: "Cada mañana preparamos el café con granos recién tostados.",
  conImagen: true,
  describeImagen: true,
  segundos: 5,
  elegido: ["camera slowly pushes in, soft window light"],
};
const sinImagen: EscenaParaMejorar = { base: "Un perro corre por la playa al atardecer", conImagen: false, segundos: 4 };
const ctx = () => {
  const lineas: string[] = [];
  return { dir: "/tmp/no-existe", log: (t: string) => void lineas.push(t), lineas };
};

const BUENA = "The barista pours steamed milk into a cup, tilting the pitcher slowly while steam rises from the counter.";
const LARGA = "Sunny lighting, warm colors, wide shot, center composition. A golden retriever runs along the wet sand at the edge of the water, paws splashing with each stride, ears flapping, while small waves roll in and recede behind it under a deep blue sky.";

describe("pedidoMejora", () => {
  it("manda cada escena con su número, su modo y lo ya elegido", () => {
    const t = pedidoMejora([conImagen, sinImagen]);
    const datos = JSON.parse(t.slice(t.indexOf("Scenes:") + 7)) as Record<string, unknown>[];
    expect(datos).toHaveLength(2);
    expect(datos[0]).toMatchObject({ n: 1, mode: "motion", clip_seconds: 5, already_chosen: conImagen.elegido, narration: conImagen.narracion });
    expect(datos[1]).toMatchObject({ n: 2, mode: "full", clip_seconds: 4 });
    expect(datos[1]).not.toHaveProperty("narration");
  });

  it("lleva las etiquetas de Wan 2.2 y no repite la narración cuando es la descripción", () => {
    const t = pedidoMejora([{ ...conImagen, base: "Hola a todos", narracion: "Hola a todos", describeImagen: false }]);
    for (const e of Object.values(ETIQUETAS_WAN).flat()) expect(t).toContain(e);
    expect(t.match(/Hola a todos/g)).toHaveLength(1);
    expect(t).toContain('"mode": "gentle"');
  });

  it("recorta una descripción enorme", () => {
    const t = pedidoMejora([{ ...sinImagen, base: "palabra ".repeat(1000) }]);
    expect(t.slice(t.indexOf("Scenes:")).length).toBeLessThan(1500);
  });
});

describe("revisarMejora", () => {
  it("acepta una frase en inglés y le quita comillas y el rótulo", () => {
    expect(revisarMejora(`  "Prompt: ${BUENA}"  `, true)).toBe(BUENA);
    expect(revisarMejora(LARGA, false)).toBe(LARGA);
  });

  it("rechaza lo que no sirve: vacío, muy corto, muy largo, sin traducir o en chino", () => {
    expect(revisarMejora(undefined, true)).toBeNull();
    expect(revisarMejora("", true)).toBeNull();
    expect(revisarMejora("A dog runs.", true)).toBeNull();
    expect(revisarMejora("word ".repeat(120), true)).toBeNull();
    expect(revisarMejora("El barista sirve la leche en la taza mientras sube el vapor", true)).toBeNull();
    expect(revisarMejora("镜头后拉，拍摄两个外国男人，走在楼梯上", true)).toBeNull();
  });

  it("deja más largo el texto → video que el que parte de una imagen", () => {
    const t = "word ".repeat(110).trim();
    expect(revisarMejora(t, false)).toBe(t);
    expect(revisarMejora(t, true)).toBeNull();
  });
});

describe("leerMejoras", () => {
  it("empareja por número aunque vengan desordenadas o con texto alrededor", () => {
    const crudo = `Claro:\n{"scenes":[{"n":2,"prompt":"${LARGA}"},{"n":1,"prompt":"${BUENA}"}]}`;
    expect(leerMejoras(crudo, [conImagen, sinImagen])).toEqual([BUENA, LARGA]);
  });

  it("sin número vale el orden sólo si vinieron todas", () => {
    expect(leerMejoras(JSON.stringify({ scenes: [{ prompt: BUENA }, { prompt: LARGA }] }), [conImagen, sinImagen])).toEqual([BUENA, LARGA]);
    expect(leerMejoras(JSON.stringify({ scenes: [{ prompt: LARGA }] }), [conImagen, sinImagen])).toEqual([null, null]);
  });

  it("una respuesta rota o con otra forma no mejora nada", () => {
    expect(leerMejoras("no es JSON", [conImagen])).toEqual([null]);
    expect(leerMejoras('{"scenes":"nada"}', [conImagen])).toEqual([null]);
    expect(leerMejoras('{"scenes":[null]}', [conImagen])).toEqual([null]);
  });
});

describe("mejorarPromptsVideo", () => {
  it("devuelve una por escena y deja como estaba la que no sirvió", async () => {
    const c = ctx();
    const r = await mejorarPromptsVideo([conImagen, sinImagen], c, { preguntar: async () => JSON.stringify({ scenes: [{ n: 1, prompt: BUENA }, { n: 2, prompt: "Un perro corre" }] }) });
    expect(r).toEqual([{ prompt: BUENA, mejorado: true }, { prompt: sinImagen.base, mejorado: false }]);
    expect(c.lineas.join("\n")).toContain("1 de 2");
  });

  it("si la IA falla, sigue con las descripciones de siempre y lo anota", async () => {
    const c = ctx();
    const r = await mejorarPromptsVideo([conImagen], c, { preguntar: async () => { throw new Error("La IA local está apagada"); } });
    expect(r).toEqual([{ prompt: conImagen.base, mejorado: false }]);
    expect(c.lineas.join("\n")).toContain("La IA local está apagada");
  });

  it("si se canceló el trabajo, no lo esconde", async () => {
    const corte = new AbortController();
    corte.abort();
    await expect(mejorarPromptsVideo([conImagen], { ...ctx(), signal: corte.signal }, { preguntar: async () => { throw new Error("cancelado"); } })).rejects.toThrow("cancelado");
  });

  it("sin escenas no pregunta", async () => {
    let llamadas = 0;
    expect(await mejorarPromptsVideo([], ctx(), { preguntar: async () => (llamadas++, "{}") })).toEqual([]);
    expect(llamadas).toBe(0);
  });
});
