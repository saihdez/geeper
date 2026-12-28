/** «Tu foto en video» y el tablero desde una idea: pedidos, la fila y retomar sin repetir (la tarjeta y la red son de mentira). */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, expect, it, vi } from "vitest";
import { pasosFotoVideo, PedidoFotoVideo } from "@/lib/foto-video";
import { PLANTILLAS_INICIALES } from "@/lib/plantillas";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-foto-video-"));
process.env.GEEPER_DATA = dir;
process.env.GEEPER_DB = path.join(dir, "prueba.db");
const ffmpeg = (args: string[]) => execFileSync(process.env.GEEPER_FFMPEG ?? "ffmpeg", ["-v", "error", "-y", ...args]);

const g = vi.hoisted(() => ({ imagenes: [] as Record<string, unknown>[], planos: [] as Record<string, unknown>[], cortarEn: 0 }));
vi.mock("@/lib/wan2gp", async (original) => ({
  ...(await original<typeof import("@/lib/wan2gp")>()),
  instalacionWan2gp: () => ({}),
  generarImagenesLote: async (o: { ajustes: Record<string, unknown>[] }) => { g.imagenes.push(...o.ajustes); return o.ajustes.map(() => path.join(dir, "foto.png")); },
  generarPlano: async (o: { ajustes: Record<string, unknown> }) => {
    g.planos.push(o.ajustes);
    if (g.planos.length === g.cortarEn) throw new Error("se cortó");
    return path.join(dir, "plano.mp4");
  },
}));
vi.mock("@/servicios/medios-libres", () => ({
  buscarLibres: async () => ({ medios: Array.from({ length: 12 }, (_, i) => ({ id: `cm-${i}`, tipo: "imagen", titulo: `Foto ${i}`, autor: "Ana", licencia: i % 2 ? "by" : "cc0", licenciaNombre: "CC BY 4.0", fuente: "Wikimedia Commons", pagina: "https://x" })) }),
  bajarLibre: async (m: { id: string }, a: string) => {
    if (m.id === "cm-1") throw new Error("no baja");
    fs.copyFileSync(path.join(dir, "foto.png"), path.join(a, `${m.id}.png`));
    return `${m.id}.png`;
  },
}));

let tokens: string[] = [];
beforeAll(async () => {
  execFileSync(path.join(process.cwd(), "node_modules", ".bin", "prisma"), ["db", "push"], { env: process.env, stdio: "ignore" });
  const { db } = await import("@/lib/db");
  const base = PLANTILLAS_INICIALES[0]!;
  await db.plantilla.create({ data: { slug: base.slug, nombre: base.nombre, datos: base.datos } });
  ffmpeg(["-f", "lavfi", "-i", "testsrc=s=800x600:d=1", "-frames:v", "1", path.join(dir, "foto.png")]);
  ffmpeg(["-f", "lavfi", "-i", "testsrc=s=544x960:r=64:d=1", "-pix_fmt", "yuv420p", path.join(dir, "plano.mp4")]);
  const { guardarMedio } = await import("@/servicios/artcraft-motor/medios");
  tokens = [];
  for (let i = 0; i < 2; i++) tokens.push((await guardarMedio({ ruta: path.join(dir, "foto.png") }, { origen: "subido" })).token);
}, 60_000);

const nada = async () => {};

it("los pasos se dicen antes de empezar, y una transición pide dos fotos", () => {
  expect(pasosFotoVideo("producto", true).map((p) => p.paso)).toEqual(["fotos", "animar", "unir", "musica"]);
  expect(pasosFotoVideo("transicion", false).map((p) => p.paso)).toEqual(["animar", "unir"]);
  expect(PedidoFotoVideo.safeParse({ modo: "transicion", fotos: tokens.slice(0, 1) }).success).toBe(false);
  expect(PedidoFotoVideo.safeParse({ modo: "producto", fotos: [] }).success).toBe(false);
  expect(PedidoFotoVideo.parse({ modo: "producto", fotos: [tokens[0]], texto: "taza\nazul" })).toMatchObject({ texto: "taza azul", lugar: "estudio", formato: "9:16" });
});

it("tu producto: tres fotos desde la tuya, tres tomas y la música; si se corta, retoma donde iba", async () => {
  const { db } = await import("@/lib/db");
  const { crearFotoVideo, pedirFotoVideo } = await import("@/servicios/foto-video");
  const pedido = PedidoFotoVideo.parse({ modo: "producto", fotos: tokens, texto: "una «taza» azul.", lugar: "mesa", animo: "upbeat" });
  const p = await pedirFotoVideo(pedido);
  expect(await db.trabajo.findFirst({ where: { proyectoId: p.id } })).toMatchObject({ tipo: "foto.video", usaGpu: true, payload: { cadena: ["musica.generar", "render.entregar"] } });
  const ctx = { dir: path.join(dir, p.slug), log: () => {} };
  g.cortarEn = 2;
  await expect(crearFotoVideo(ctx, p.id, pedido, nada)).rejects.toThrow("se cortó");
  g.cortarEn = 0;
  expect(await crearFotoVideo(ctx, p.id, pedido, nada)).toMatchObject({ tomas: 3 });
  expect(g.imagenes).toHaveLength(3);
  expect(g.imagenes[0]).toMatchObject({ model_type: "qwen_image_edit_plus2_20B", image_refs: [1, 2].map((n) => path.join(ctx.dir, "build", "foto-video", `entrada-${n}.png`)) });
  expect(g.imagenes[0]!.prompt).toContain("(una taza azul)");
  // La primera, la que se cortó y las dos que faltaban.
  expect(g.planos).toHaveLength(4);
  expect(g.planos[0]).toMatchObject({ model_type: "i2v_2_2", image_prompt_type: "S" });
}, 60_000);

it("de una foto a otra: las dos con la misma medida, y la del final va como último cuadro", async () => {
  const { crearFotoVideo, pedirFotoVideo } = await import("@/servicios/foto-video");
  const pedido = PedidoFotoVideo.parse({ modo: "transicion", fotos: tokens });
  const p = await pedirFotoVideo(pedido);
  const base = path.join(dir, p.slug, "build", "foto-video");
  g.planos = [];
  expect(await crearFotoVideo({ dir: path.join(dir, p.slug), log: () => {} }, p.id, pedido, nada)).toMatchObject({ tomas: 1 });
  expect(g.planos[0]).toMatchObject({ image_prompt_type: "SE", image_start: path.join(base, "inicio.png"), image_end: path.join(base, "fin.png"), resolution: "544x960" });
  for (const f of ["inicio.png", "fin.png"]) expect(execFileSync("ffprobe", ["-v", "error", "-show_entries", "stream=width,height", "-of", "csv=p=0", path.join(base, f)], { encoding: "utf8" }).trim()).toBe("544,960");
}, 60_000);

it("un tablero desde una idea trae ocho fotos aunque una no baje, y nombra a los autores que lo piden", async () => {
  const { tableroDeIdea } = await import("@/servicios/tablero-idea");
  const t = await tableroDeIdea("cafetería con plantas");
  expect(t.nombre).toBe("cafetería con plantas");
  expect(t.piezas.filter((p) => p.tipo === "imagen")).toHaveLength(8);
  const notas = t.piezas.flatMap((p) => (p.tipo === "nota" ? [p.texto] : []));
  expect(notas[0]).toBe("cafetería con plantas");
  expect(notas[1]).toMatch(/^Fotos de: .*Ana/);
});

it("alguien muestra tu producto: la primera foto crea a la persona y las otras dos la repiten", async () => {
  const { crearFotoVideo, pedirFotoVideo } = await import("@/servicios/foto-video");
  const pedido = PedidoFotoVideo.parse({ modo: "persona", fotos: tokens, quien: "hombre", texto: "una crema" });
  const p = await pedirFotoVideo(pedido);
  const base = path.join(dir, p.slug, "build", "foto-video");
  g.imagenes = [];
  g.planos = [];
  expect(await crearFotoVideo({ dir: path.join(dir, p.slug), log: () => {} }, p.id, pedido, nada)).toMatchObject({ tomas: 3 });
  const entradas = [1, 2].map((n) => path.join(base, `entrada-${n}.png`));
  expect(g.imagenes.map((i) => i.image_refs)).toEqual([entradas, ...[2, 3].map(() => [path.join(base, "foto-1.png"), ...entradas])]);
  expect(g.imagenes[0]!.prompt).toContain("adult man");
  expect(g.imagenes[1]!.prompt).toContain("Picture 1 shows the person");
  expect(PedidoFotoVideo.safeParse({ ...pedido, fotos: [...tokens, tokens[0]] }).success).toBe(false);
  await expect(pedirFotoVideo(PedidoFotoVideo.parse({ ...pedido, presentador: "el_0123456789abcdef" }))).rejects.toThrow();
}, 60_000);

it("la cámara gira: cada toma llega a la foto donde empieza la siguiente y la última vuelve al principio", async () => {
  const { crearFotoVideo, pedirFotoVideo } = await import("@/servicios/foto-video");
  const pedido = PedidoFotoVideo.parse({ modo: "giro", fotos: tokens.slice(0, 1) });
  const p = await pedirFotoVideo(pedido);
  g.imagenes = [];
  g.planos = [];
  expect(await crearFotoVideo({ dir: path.join(dir, p.slug), log: () => {} }, p.id, pedido, nada)).toMatchObject({ tomas: 4 });
  expect(g.imagenes.map((i) => String(i.prompt).slice(0, 40))).toEqual(["Rotate the camera 90 degrees to the right", "Move the camera behind the subject to sho", "Rotate the camera 90 degrees to the left "].map((s) => s.slice(0, 40)));
  for (const [i, x] of g.planos.entries()) expect(x).toMatchObject({ image_prompt_type: "SE", image_end: g.planos[(i + 1) % 4]!.image_start });
}, 60_000);
