/** Workflows en automático: la receta por objetivo, lo que de verdad pide cada una, el idioma y las descargas cortadas. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import { aplicarCambios, conSemillasNuevas, entradasDeReceta, normalizarCatalogo, type GrafoUi } from "@/lib/comfyui";
import { bajarModelo, bloqueo } from "@/lib/workflows";
import { compararRecetas, OBJETIVOS, recomendable, sirvePara } from "@/lib/workflows-objetivos";
import { LETRA } from "@/lib/workflows-texto";
import { pareceIngles, pedidoEnIngles } from "@/servicios/workflows-idioma";
import en from "../mensajes/en/escenas.json";
import es from "../mensajes/es/escenas.json";

const grafo: GrafoUi = {
  nodes: [
    { id: 1, type: "LoadImage", mode: 4, widgets_values: ["ejemplo.png"], outputs: [{ links: [10] }] },
    { id: 2, type: "ImageScale", mode: 4, inputs: [{ name: "image", link: 10 }], outputs: [{ links: [11] }] },
    { id: 3, type: "Video", mode: 0, inputs: [{ name: "image", link: 11 }] },
    { id: 4, type: "LoadImage", mode: 0, widgets_values: ["otra.png"], outputs: [{ links: [12] }] },
    { id: 5, type: "Variante", mode: 2, inputs: [{ name: "image", link: 12 }] },
    { id: 6, type: "LoadImage", mode: 0, widgets_values: ["buena.png"], outputs: [{ links: [13] }] },
    { id: 7, type: "Editar", mode: 0, inputs: [{ name: "image", link: 13 }] },
  ],
};
const entrada = (nodo: number) => ({ nodo, tipo: "LoadImage", archivo: "x.png", medio: "image" });

describe("lo que pide una receta", () => {
  it("no pide el archivo de una variante apagada, y sí el de la encendida; uno salteado es opcional", () => {
    expect(entradasDeReceta(grafo, [entrada(1), entrada(4)]).map((e) => [e.nodo, e.opcional])).toEqual([[1, true], [6, false]]);
    expect(entradasDeReceta(grafo, [entrada(6)]).map((e) => e.nodo)).toEqual([6]);
  });

  it("al subir el archivo de un nodo salteado, lo enciende hasta la receta", () => {
    const w = aplicarCambios(grafo, { archivos: [{ nodo: 1, nombre: "mia.png" }] });
    expect(w.nodes!.slice(0, 3).map((n) => n.mode)).toEqual([0, 0, 0]);
    expect(w.nodes![0]!.widgets_values).toEqual(["mia.png"]);
    expect(aplicarCambios(grafo, {}).nodes![0]!.mode).toBe(4);
  });

  it("cada pedido lleva una semilla nueva, sin tocar las que llegan por cable", () => {
    const api = { "1": { inputs: { seed: 5, steps: 8 } }, "2": { inputs: { noise_seed: 5 } }, "3": { inputs: { seed: ["1", 0] } } };
    expect(conSemillasNuevas(api, () => 99)).toEqual({ "1": { inputs: { seed: 99, steps: 8 } }, "2": { inputs: { noise_seed: 99 } }, "3": { inputs: { seed: ["1", 0] } } });
    expect(api["1"].inputs.seed).toBe(5);
  });

  it("FILM pide su paquete; una receta con piezas que Geeper no instala queda bloqueada antes de empezar", () => {
    const [film, audio] = normalizarCatalogo([{ title: "Video", templates: [
      { name: "utility-frame_interpolation-film", requiresCustomNodes: ["comfyui_controlnet_aux"] },
      { name: "utility-audioseparation", requiresCustomNodes: ["comfyui-videohelpersuite"] },
    ] }]);
    expect(film!.complementos).toContain("comfyui-frame-interpolation");
    expect(bloqueo(film!)).toBeNull();
    expect(bloqueo(audio!)).toMatch(/no instala por seguridad/);
  });
});

describe("¿Qué quieres hacer?", () => {
  const w = (id: string, x: object = {}) => ({ id, categoria: "Imágenes", tipo: "image", etiquetas: [] as string[], entradas: 1, tamano: 10e9, local: true, bloqueo: null, aviso: null, comunidad: false, uso: 0, ...x });

  it("deja sólo las recetas que hacen eso, con lo que pide de verdad cada una", () => {
    expect(sirvePara(w("editar", { etiquetas: ["Image Edit"] }), "cambiarFoto")).toBe(true);
    expect(sirvePara(w("editar-video", { etiquetas: ["Image Edit"], categoria: "Video" }), "cambiarFoto")).toBe(false);
    expect(sirvePara(w("dibujar", { etiquetas: ["Text to Image"], entradas: 0 }), "imagen")).toBe(true);
    expect(sirvePara(w("con-guia", { etiquetas: ["Text to Image"] }), "imagen")).toBe(false);
    expect(sirvePara(w("video_wan2_2_5B_ti2v", { etiquetas: ["Text to Video"] }), "animarFoto")).toBe(true);
    expect(sirvePara(w("x"), "no-existe")).toBe(false);
  });

  it("primero la elegida; después sin permisos, descargadas y más usadas; al final lo que no cabe o no se puede", () => {
    const [primera, segunda] = OBJETIVOS.find((o) => o.id === "cambiarFoto")!.recetas! as [string, string];
    const lista = [
      w("bloqueada", { bloqueo: "No", uso: 99 }), w("pesada", { tamano: 40e9, uso: 98 }), w("experimental", { aviso: "Ojo", uso: 97 }),
      w("comunidad", { comunidad: true, uso: 96 }), w("usada", { uso: 50 }), w("poco-usada", { uso: 1 }), w("descargada", { lista: true }), w(segunda), w(primera),
    ];
    expect(lista.sort(compararRecetas("cambiarFoto")).map((x) => x.id)).toEqual([primera, segunda, "descargada", "usada", "poco-usada", "comunidad", "pesada", "experimental", "bloqueada"]);
    expect(lista.filter(recomendable)).toHaveLength(6);
  });

  it("cada objetivo tiene sus textos en los dos idiomas", () => {
    for (const { id } of OBJETIVOS) for (const m of [es, en]) expect((m.workflows.objetivo as Record<string, { titulo: string; texto: string }>)[id], id).toMatchObject({ titulo: expect.any(String), texto: expect.any(String) });
  });
});

const receta = vi.hoisted(() => ({ id: "musica", titulo: "Música", categoria: "Audio y música", etiquetas: [] as string[] }));
vi.mock("@/lib/comfyui", async (orig) => ({
  ...(await orig<typeof import("@/lib/comfyui")>()),
  leerCatalogo: async () => ({ workflows: [receta], archivos: {} }),
  leerWorkflowJson: async () => ({}),
  textosDeWorkflow: () => [{ nodo: "1", indice: 0, etiqueta: "Estilo de la música", valor: "" }, { nodo: "1", indice: 1, etiqueta: "Letra", valor: "" }],
}));

describe("lo escrito pasa al inglés", () => {
  const ctx = { dir: "/tmp", log: () => undefined };
  const pedido = { workflow: "musica", archivos: [], textos: [{ nodo: "1", indice: 0, valor: "pop alegre" }, { nodo: "1", indice: 1, valor: "te quiero" }] };

  it("traduce el estilo y deja la letra como está", async () => {
    expect(LETRA).toBe("Letra");
    const r = await pedidoEnIngles(pedido, ctx, async () => '{"textos":["happy pop"]}');
    expect(r.textos.map((t) => t.valor)).toEqual(["happy pop", "te quiero"]);
  });

  it("si la IA falla o contesta mal, sigue con lo que escribió la persona", async () => {
    expect(await pedidoEnIngles(pedido, ctx, async () => { throw new Error("apagada"); })).toEqual(pedido);
    expect(await pedidoEnIngles(pedido, ctx, async () => '{"textos":[]}')).toEqual(pedido);
  });

  it("un pedido corto que crea desde cero se completa con detalle; uno largo o de otra receta, sólo se traduce", async () => {
    receta.etiquetas = ["Text to Image"];
    const preguntar = vi.fn(async () => '{"textos":["x"]}');
    const con = (valor: string) => pedidoEnIngles({ ...pedido, textos: [{ nodo: "1", indice: 0, valor }] }, ctx, preguntar);
    await con("a cat on the roof");
    expect(preguntar.mock.lastCall!.at(0)).toContain("Expand: [1]");
    await con("un gato ".repeat(20));
    expect(preguntar.mock.lastCall!.at(0)).not.toContain("Expand: [");
    // Con una foto no se suma nada: podría contradecirla.
    await pedidoEnIngles({ ...pedido, archivos: [{ nodo: 1, nombre: "a.png" }], textos: [{ nodo: "1", indice: 0, valor: "gato negro" }] }, ctx, preguntar);
    expect(preguntar.mock.lastCall!.at(0)).not.toContain("Expand: [");
    receta.etiquetas = [];
    await con("gato negro");
    expect(preguntar.mock.lastCall!.at(0)).not.toContain("Expand: [");
  });

  it("no despierta a la IA por un texto en inglés", async () => {
    expect(pareceIngles("a cat on the roof")).toBe(true);
    expect(pareceIngles("gato negro")).toBe(false);
    expect(pareceIngles("un gato en el techo")).toBe(false);
    const preguntar = vi.fn();
    await pedidoEnIngles({ ...pedido, textos: [{ nodo: "1", indice: 0, valor: "happy pop with the piano" }] }, ctx, preguntar);
    expect(preguntar).not.toHaveBeenCalled();
  });
});

describe("una descarga cortada sigue donde iba", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-corte-"));
  afterEach(() => vi.unstubAllGlobals());
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));
  const cuerpo = (texto: string, colgar = false) => new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(texto)); if (!colgar) c.close(); } });

  it("pide sólo lo que falta y junta el archivo", async () => {
    const pedir = vi.fn()
      .mockResolvedValueOnce(new Response(cuerpo("hola "), { status: 200, headers: { "content-length": "10" } }))
      .mockResolvedValueOnce(new Response(cuerpo("mundo"), { status: 206, headers: { "content-length": "5" } }));
    vi.stubGlobal("fetch", pedir);
    const destino = path.join(dir, "a.bin");
    await bajarModelo("https://example.invalid/a", destino, () => {}, undefined, { esperaMs: 1 });
    expect(fs.readFileSync(destino, "utf8")).toBe("hola mundo");
    expect(pedir.mock.calls[1]![1].headers).toEqual({ range: "bytes=5-" });
  });

  it("si se queda quieta, la da por cortada", async () => {
    const pedir = vi.fn()
      .mockResolvedValueOnce(new Response(cuerpo("hola ", true), { status: 200, headers: { "content-length": "10" } }))
      .mockResolvedValueOnce(new Response(cuerpo("mundo"), { status: 206, headers: { "content-length": "5" } }));
    vi.stubGlobal("fetch", pedir);
    const destino = path.join(dir, "b.bin");
    await bajarModelo("https://example.invalid/b", destino, () => {}, undefined, { esperaMs: 1, quietaMs: 100 });
    expect(fs.readFileSync(destino, "utf8")).toBe("hola mundo");
  });

  it("un archivo que no existe no se reintenta ni deja restos", async () => {
    const pedir = vi.fn(async () => new Response("no", { status: 404 }));
    vi.stubGlobal("fetch", pedir);
    const destino = path.join(dir, "c.bin");
    await expect(bajarModelo("https://example.invalid/c", destino, () => {}, undefined, { esperaMs: 1 })).rejects.toThrow(/No se pudo bajar c\.bin \(404\)/);
    expect(pedir).toHaveBeenCalledTimes(1);
    expect(fs.readdirSync(dir)).not.toContain("c.bin.part");
  });
});
