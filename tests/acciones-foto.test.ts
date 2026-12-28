import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import en from "../mensajes/en/acciones.json";
import es from "../mensajes/es/acciones.json";
import { ACCIONES_FOTO, faltaAccion, HERRAMIENTAS_FOTO, instruccionAccion, TEMAS_ACCION } from "@/lib/acciones-foto";
import { PYTHON_CARAS } from "@/lib/caras";
import { FFMPEG, FFPROBE } from "@/lib/rutas";
import { ajustesZona, pegarZona, prepararZona } from "@/lib/zona";
import { agrandarFoto, medidasAgrandar } from "@/servicios/agrandar-foto";
import { generarParaArtcraft } from "@/servicios/artcraft-motor/generar";
import { guardarMedio, leerMedio, rutaArchivo } from "@/servicios/artcraft-motor/medios";
import { PedidoEstudio, planDeAccion } from "@/servicios/estudio-imagenes";
import { comoTrabajoImagen } from "@/servicios/shady/imagenes";

const correr = promisify(execFile);
const CLAVE = "3f1c2b8a-4d5e-4f60-8a7b-9c0d1e2f3a4b";
type Textos = { titulo: string; que: string; pista?: string; opciones?: Record<string, string> };

describe("catálogo de acciones", () => {
  for (const [idioma, textos] of [["es", es], ["en", en]] as const) {
    it(`cada acción tiene sus textos y los de sus opciones (${idioma})`, () => {
      const lista = textos.lista as Record<string, Textos>;
      expect(Object.keys(lista).sort()).toEqual(ACCIONES_FOTO.map((a) => a.id).sort());
      for (const a of ACCIONES_FOTO) {
        expect(lista[a.id]!.titulo && lista[a.id]!.que, a.id).toBeTruthy();
        expect(Object.keys(lista[a.id]!.opciones ?? {}).sort(), a.id).toEqual(Object.keys(a.opciones ?? {}).sort());
        expect(!!lista[a.id]!.pista, a.id).toBe(!!a.texto);
      }
      expect(Object.keys(textos.temas).sort()).toEqual([...TEMAS_ACCION].sort());
      expect(Object.keys(textos.herramientas).sort()).toEqual(Object.keys(HERRAMIENTAS_FOTO).sort());
    });
  }

  it("la instrucción lleva la opción elegida, y una desconocida cae en la primera", () => {
    const luz = ACCIONES_FOTO.find((a) => a.id === "luz")!;
    expect(instruccionAccion(luz, { opcion: "neon", texto: "", fotos: 1 })).toContain("neon");
    expect(instruccionAccion(luz, { opcion: "constructor", texto: "", fotos: 1 })).toContain("golden hour");
  });

  it("la frase de la persona no puede cerrar las comillas de la instrucción", () => {
    const juntar = ACCIONES_FOTO.find((a) => a.id === "juntar")!;
    expect(instruccionAccion(juntar, { texto: 'Hola" y\n«adiós»', fotos: 2 })).toContain("Hola y adiós");
  });

  it("lo que lleva un texto a la vista no se lo pide al modelo: lo escribe Geeper", () => {
    for (const a of ACCIONES_FOTO.filter((x) => x.rotulo)) {
      const i = instruccionAccion(a, { texto: "Promo 2x1", fotos: 1 });
      expect(i, a.id).not.toContain("Promo");
      expect(i, a.id).toMatch(/not add any text|No text/);
    }
    expect(ACCIONES_FOTO.filter((a) => a.rotulo).map((a) => a.id).sort()).toEqual(["anuncio", "portada", "tarjeta"]);
  });

  it("dice qué falta", () => {
    const de = (id: string) => ACCIONES_FOTO.find((a) => a.id === id)!;
    expect(faltaAccion(de("juntar"), { fotos: 1, texto: "", zona: false })).toBe("fotos");
    expect(faltaAccion(de("quitar"), { fotos: 1, texto: "", zona: false })).toBe("zona");
    expect(faltaAccion(de("cambiar"), { fotos: 1, texto: " ", zona: true })).toBe("texto");
    expect(faltaAccion(de("dibujo"), { fotos: 1, texto: "", zona: false })).toBeNull();
  });
});

describe.skipIf(!existsSync(PYTHON_CARAS))("con archivos", () => {
  let dir = "";
  let foto = "";
  let mascara = "";
  const antes = process.env.GEEPER_DATA;
  const pintar = (filtro: string, salida: string) => correr(FFMPEG, ["-v", "error", "-y", "-f", "lavfi", "-i", filtro, "-frames:v", "1", salida]);
  const pixel = async (ruta: string, x: number, y: number) => [...(await correr(FFMPEG, ["-v", "error", "-i", ruta, "-vf", `format=rgb24,crop=1:1:${x}:${y}:exact=1`, "-f", "rawvideo", "-"], { encoding: "buffer" })).stdout];
  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "geeper-acciones-"));
    process.env.GEEPER_DATA = dir;
    await pintar("color=c=0x204060:s=1600x1200", path.join(dir, "foto.png"));
    await pintar("color=c=black:s=800x600,drawbox=x=100:y=100:w=100:h=100:c=white:t=fill", path.join(dir, "mascara.png"));
    await pintar("color=c=0xe01010:s=64x64", path.join(dir, "rojo.png"));
    foto = (await guardarMedio({ ruta: path.join(dir, "foto.png") }, { origen: "subido", nombre: "foto" })).token;
    mascara = (await guardarMedio({ ruta: path.join(dir, "mascara.png") }, { origen: "subido", interno: true })).token;
  });
  afterAll(async () => {
    if (antes === undefined) delete process.env.GEEPER_DATA;
    else process.env.GEEPER_DATA = antes;
    await rm(dir, { recursive: true, force: true });
  });
  const pedido = (d: object) => {
    const p = PedidoEstudio.parse({ herramienta: "acciones", fotos: [foto], que: "Prueba", clave: CLAVE, ...d });
    if (p.herramienta !== "acciones") throw new Error("no");
    return p;
  };

  it("arma el plan de una acción normal, de pincel y de ampliar", async () => {
    expect(await planDeAccion(pedido({ accion: "dibujo", opcion: "anime" }), true)).toMatchObject({ referencias: [foto], resolucion: "1472x1104" });
    expect(await planDeAccion(pedido({ accion: "quitar", mascara }), true)).toMatchObject({ zona: { mascara } });
    expect(await planDeAccion(pedido({ accion: "ampliar", opcion: "1:1" }), true)).toMatchObject({ zona: { forma: "1:1" } });
    await expect(planDeAccion(pedido({ accion: "quitar" }), true)).rejects.toThrow(/Pinta/);
    await expect(planDeAccion(pedido({ accion: "juntar" }), true)).rejects.toThrow(/dos fotos/);
  });

  it("más nítida: con ComfyUI agranda de verdad; sin él, retoca como antes", async () => {
    expect(await planDeAccion(pedido({ accion: "mejorar" }), true, false)).not.toHaveProperty("agrandar");
    const plan = await planDeAccion(pedido({ accion: "mejorar" }), true, true);
    expect(plan).toMatchObject({ agrandar: true, referencias: [foto] });
    const etapas: string[] = [];
    const r = await generarParaArtcraft({ log: () => {}, etapa: (e: string) => etapas.push(e) } as never, "t2", { plan }, {
      imagenes: async () => { throw new Error("no"); }, plano: async () => { throw new Error("no"); },
      agrandar: async (ctx, _id, f, _s, salida) => { ctx.avanzar?.({ etapa: "Bajando", avance: 0.1 }); expect([f.ancho, f.alto]).toEqual([1600, 1200]); await pintar("color=c=0x10e010:s=128x96", salida); },
    });
    expect(etapas).toEqual(["Bajando"]);
    expect((await leerMedio(r.medios[0]!))!).toMatchObject({ ancho: 128, alto: 96, motor: "SeedVR2" });
  });

  it("agrandar: al doble con tope, y una foto grande nunca sale más chica", async () => {
    expect(medidasAgrandar(800, 600)).toEqual({ trabajo: { ancho: 1600, alto: 1200 }, final: { ancho: 1600, alto: 1200 } });
    expect(medidasAgrandar(4000, 3000)).toEqual({ trabajo: { ancho: 3072, alto: 2304 }, final: { ancho: 4000, alto: 3000 } });
    // Una falsa ComfyUI que devuelve lo que recibió.
    const comfy = path.join(dir, "comfy"), salida = path.join(dir, "grande.png");
    let grafo: Record<string, { class_type: string; inputs: Record<string, unknown> }> = {};
    await agrandarFoto({ log: () => {} } as never, "t3", { ruta: path.join(dir, "foto.png"), ancho: 1600, alto: 1200 }, 7, salida, {
      dir: comfy, bajar: async () => {},
      ejecutar: async (_c, o) => {
        grafo = (await o.pedido(undefined as never)) as never;
        await mkdir(path.join(comfy, "output"), { recursive: true });
        await copyFile(path.join(comfy, "input", String(grafo.foto!.inputs.image)), path.join(comfy, "output", "x.png"));
        return { outputs: { guardar: { images: [{ filename: "x.png", subfolder: "", type: "output" }] } } } as never;
      },
    });
    // Cada cable sale de un nodo que existe.
    for (const n of Object.values(grafo)) for (const v of Object.values(n.inputs)) if (Array.isArray(v)) expect(Object.keys(grafo)).toContain(v[0]);
    const { stdout } = await correr(FFPROBE, ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", salida]);
    expect(stdout.trim()).toBe("3072,2304");
    expect(existsSync(path.join(comfy, "output", "x.png")) || existsSync(path.join(comfy, "input", String(grafo.foto!.inputs.image)))).toBe(false);
  });

  it("el texto de la portada va en el plan, aparte de la instrucción", async () => {
    expect(await planDeAccion(pedido({ accion: "portada", texto: "Lo probé «30» días." }), true)).toMatchObject({ rotulo: { texto: "Lo probé 30 días", lugar: "lado" } });
  });

  it("rellena sólo la zona: lo de afuera queda igual, píxel a píxel", async () => {
    const plan = await planDeAccion(pedido({ accion: "quitar", mascara }), true);
    let pedidos: Record<string, unknown> = {};
    const r = await generarParaArtcraft({ log: () => {} } as never, "t1", { plan }, {
      imagenes: async (op) => { pedidos = op.ajustes; const s = path.join(op.dirCorrida, "salida.png"); await pintar("color=c=0xe01010:s=64x64", s); return [s]; },
      plano: async () => { throw new Error("no"); },
    });
    expect(pedidos).toMatchObject({ image_mode: 2, model_mode: 1, video_prompt_type: "VAG" });
    const m = (await leerMedio(r.medios[0]!))!;
    expect([m.ancho, m.alto]).toEqual([1600, 1200]);
    expect(await pixel(rutaArchivo(m), 300, 300)).toEqual(await pixel(path.join(dir, "rojo.png"), 5, 5));
    expect(await pixel(rutaArchivo(m), 900, 900)).toEqual(await pixel(path.join(dir, "foto.png"), 900, 900));
  });

  it("ampliar conserva la foto en el centro y rellena los bordes", async () => {
    const z = await prepararZona(path.join(dir, "foto.png"), dir, "9:16");
    const [w, h] = z.resolucion.split("x").map(Number) as [number, number];
    expect(w % 16 + h % 16).toBe(0);
    expect(w / h).toBeCloseTo(9 / 16, 1);
    expect(ajustesZona(z, "x", 1, 5)).toMatchObject({ image_guide: z.recorte, image_mask: z.mascara });
    const salida = path.join(dir, "ampliada.png");
    await pegarZona(dir, path.join(dir, "rojo.png"), salida);
    expect(await pixel(salida, 800, 20)).toEqual(await pixel(path.join(dir, "rojo.png"), 5, 5));
    expect(await pixel(salida, 800, 1422)).toEqual(await pixel(path.join(dir, "foto.png"), 800, 600));
    await expect(prepararZona(path.join(dir, "foto.png"), dir, "4:3")).rejects.toThrow(/ya tiene esa forma/);
  });
});

it("«Tus imágenes» muestra lo hecho con una acción, con su nombre y su foto de partida", () => {
  const token = "m_" + "a".repeat(32);
  const plan = { clase: "image", modelo: "nano_banana_pro", prompt: "Restore", referencias: [token], resolucion: "1280x1280", cantidad: 1 };
  const t = comoTrabajoImagen({ id: "t1", estado: "hecho", etapa: "", progreso: 1, error: null, payload: { plan, herramienta: "acciones", que: "Arreglar foto vieja", accion: "restaurar" }, resultado: { medios: [token] }, creado: new Date(0), iniciado: null, terminado: null });
  expect(t).toMatchObject({ pedido: "Arreglar foto vieja", accion: "restaurar", origen: token });
});
