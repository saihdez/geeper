/** «Video de modelo»: lo recomendado, las poses, la elección y retomar sin repetir (la tarjeta es de mentira). */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, expect, it, vi } from "vitest";
import { PLANTILLAS_INICIALES } from "@/lib/plantillas";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-modelo-"));
process.env.GEEPER_DATA = dir;
process.env.GEEPER_DB = path.join(dir, "prueba.db");
const ffmpeg = (args: string[]) => execFileSync(process.env.GEEPER_FFMPEG ?? "ffmpeg", ["-v", "error", "-y", ...args]);

const g = vi.hoisted(() => ({ retratos: 0, fotos: [] as number[], planos: [] as Record<string, unknown>[], cortarEn: 0, fotosPerdidas: 0 }));
vi.mock("@/lib/wan2gp", async (original) => ({
  ...(await original<typeof import("@/lib/wan2gp")>()),
  instalacionWan2gp: () => ({}),
  generarImagenes: async () => { g.retratos++; return Array(4).fill(path.join(dir, "foto.png")); },
  generarImagenesLote: async (o: { ajustes: unknown[] }) => { g.fotos.push(o.ajustes.length); const salen = o.ajustes.length - g.fotosPerdidas; g.fotosPerdidas = 0; return o.ajustes.map((_, i) => (i < salen ? path.join(dir, "foto.png") : null)); },
  generarPlano: async (o: { ajustes: Record<string, unknown> }) => {
    g.planos.push(o.ajustes);
    if (g.planos.length === g.cortarEn) throw new (await original<typeof import("@/lib/wan2gp")>()).Wan2gpColgado(60_000, "");
    return path.join(dir, "plano.mp4");
  },
}));
// La cara más clara, en las fotos 2, 3, 5 y 6.
vi.mock("@/lib/caras", async (original) => ({
  ...(await original<typeof import("@/lib/caras")>()),
  detectarCaras: async (_: unknown, assets: { id: string }[]) => Object.fromEntries(assets.map((a) => [a.id, /foto-[2356]\.png/.test(a.id) ? { confianza: 0.95 } : null])),
}));

beforeAll(async () => {
  execFileSync(path.join(process.cwd(), "node_modules", ".bin", "prisma"), ["db", "push"], { env: process.env, stdio: "ignore" });
  const { db } = await import("@/lib/db");
  const base = PLANTILLAS_INICIALES[0]!;
  await db.plantilla.create({ data: { slug: base.slug, nombre: base.nombre, datos: base.datos } });
  ffmpeg(["-f", "lavfi", "-i", "testsrc=s=720x1280:d=1", "-frames:v", "1", path.join(dir, "foto.png")]);
  ffmpeg(["-f", "lavfi", "-i", "testsrc=s=480x832:r=32:d=1", "-pix_fmt", "yuv420p", path.join(dir, "plano.mp4")]);
}, 60_000);

it("sin elegir nada sale lo recomendado, y lo que no existe se rechaza", async () => {
  const { PedidoModelo } = await import("@/servicios/video-modelo");
  expect(PedidoModelo.parse({})).toEqual({ genero: "mujer", tema: "sexy", estilo: "hiperreal", imagenes: 6, formato: "9:16", modelo: "i2v", rasgos: {} });
  for (const mal of [{ modelo: "otro" }, { imagenes: 3 }, { tema: "libre" }, { rasgos: { edad: "15" } }, { rasgos: { ojos: "texto libre" } }]) expect(PedidoModelo.safeParse(mal).success).toBe(false);
});

it("todas las personas son adultas y van vestidas, en cada tema y género", async () => {
  const { descripcionModelo, GENEROS, IDS_TEMAS, PedidoModelo, promptFoto } = await import("@/servicios/video-modelo");
  for (const genero of GENEROS) for (const tema of IDS_TEMAS) {
    expect(descripcionModelo({ genero, tema, rasgos: {} })).toMatch(/^adult (woman|man), \d\d years old.*wearing/);
    expect(promptFoto(PedidoModelo.parse({ genero, tema }), "standing")).toMatch(/adult (woman|man).*Fully dressed/);
  }
});

it("los rasgos elegidos llegan al retrato y a las fotos, y caben en la descripción", async () => {
  const { descripcionModelo, PedidoModelo, promptFoto, RASGOS } = await import("@/servicios/video-modelo");
  const { MAX_DESCRIPCION } = await import("@/lib/avatares");
  const p = PedidoModelo.parse({ rasgos: { edad: "cuarentas", colorPelo: "pelirrojo", cuerpo: "curvas" } });
  for (const texto of [descripcionModelo(p), promptFoto(p, "standing")]) expect(texto).toContain("adult woman, 45 years old, red hair, curvy build, professional");
  for (const edad of Object.values(RASGOS.edad)) expect(parseInt(edad)).toBeGreaterThanOrEqual(25);
  const rasgos = Object.fromEntries(Object.entries(RASGOS).map(([r, v]) => [r, Object.keys(v).at(-1)]));
  expect(descripcionModelo(PedidoModelo.parse({ rasgos })).length).toBeLessThan(MAX_DESCRIPCION);
});

it("las poses no se repiten y las elegidas conservan su orden", async () => {
  const { CANTIDADES, elegirMejores, posesPara } = await import("@/servicios/video-modelo");
  for (const n of CANTIDADES) expect(new Set(posesPara(n)).size).toBe(n);
  expect(elegirMejores([0.1, 0.9, 0.8, 0.2, 0.9, 0.7], 4)).toEqual([2, 3, 5, 6]);
  expect(elegirMejores([0, 0, 0, 0, 0], 4)).toEqual([1, 2, 3, 4]);
});

it("si se corta a mitad, al relanzar sigue desde lo hecho y deja el video para la música y el render", async () => {
  const { db } = await import("@/lib/db");
  const { crearVideoModelo, PedidoModelo, pedirVideoModelo } = await import("@/servicios/video-modelo");
  const { leerProyecto } = await import("@/lib/almacen");
  const { listarAvatares } = await import("@/lib/avatares");
  const pedido = PedidoModelo.parse({});
  const p = await pedirVideoModelo(pedido);
  expect(await db.trabajo.findFirst({ where: { proyectoId: p.id } })).toMatchObject({
    tipo: "modelo.crear", motor: "mpt", usaGpu: true, payload: { pedido, cadena: ["musica.generar", "render.entregar"] },
  });

  const ctx = { dir: path.join(dir, p.slug), log: () => {} };
  g.cortarEn = 3;
  await expect(crearVideoModelo(ctx, p.id, pedido, async () => {})).rejects.toThrow("dejó de responder");
  g.cortarEn = 0;
  expect(await crearVideoModelo(ctx, p.id, pedido, async () => {})).toMatchObject({ tomas: 4 });

  // Un retrato y un lote de 6 fotos en total; 4 tomas buenas más la que se cortó.
  expect([g.retratos, g.fotos, g.planos.length]).toEqual([1, [6], 5]);
  expect(await listarAvatares()).toHaveLength(1);
  expect(g.planos.map((a) => path.basename(String(a.image_start)))).toEqual(["foto-2.png", "foto-3.png", "foto-5.png", "foto-5.png", "foto-6.png"]);
  expect(g.planos[0]).toMatchObject({ model_type: "i2v_2_2", resolution: "480x832", video_length: 81 });
  expect(Object.keys((await leerProyecto(p.slug))!.escenas)).toHaveLength(4);
  expect(await db.render.count({ where: { proyectoId: p.id } })).toBe(1);
}, 120_000);

it("con un retrato elegido el video sale de ése, y si cambió cómo es la persona se rechaza sin crear nada", async () => {
  const { db } = await import("@/lib/db");
  const { crearVideoModelo, PedidoModelo, pedirOpciones, pedirVideoModelo } = await import("@/servicios/video-modelo");
  const { generarPropuesta, leerPropuesta, listarAvatares } = await import("@/lib/avatares");
  const pedido = PedidoModelo.parse({ rasgos: { ojos: "verdes" } });
  const { propuesta, trabajo } = await pedirOpciones(pedido);
  expect(await db.trabajo.findUnique({ where: { id: trabajo } })).toMatchObject({ tipo: "avatar.proponer", usaGpu: true, payload: { propuesta } });
  await generarPropuesta({ dir, log: () => {} }, propuesta);
  const tercera = path.join(dir, (await leerPropuesta(propuesta))!.tomas[2]!);
  ffmpeg(["-f", "lavfi", "-i", "color=red:s=720x1280", "-frames:v", "1", tercera]);

  const antes = [await db.proyecto.count(), (await listarAvatares()).length];
  const elegida = { propuesta, toma: 3 };
  await expect(pedirVideoModelo({ ...pedido, rasgos: { ojos: "azules" }, elegida })).rejects.toThrow("pide opciones nuevas");
  expect([await db.proyecto.count(), (await listarAvatares()).length]).toEqual(antes);

  const p = await pedirVideoModelo({ ...pedido, elegida });
  const retratos = g.retratos;
  // El lote se corta con 2 de 6 fotos hechas: la segunda vuelta pide sólo las otras 4.
  g.fotos = [];
  g.fotosPerdidas = 4;
  await crearVideoModelo({ dir: path.join(dir, p.slug), log: () => {} }, p.id, { ...pedido, elegida }, async () => {});
  expect(g.retratos).toBe(retratos);
  expect(g.fotos).toEqual([6, 4]);
  expect(await listarAvatares()).toHaveLength(antes[1]! + 1);
  expect(fs.readFileSync(path.join(dir, p.slug, "build", "modelo", "retrato.png"))).toEqual(fs.readFileSync(tercera));

  // Otro video con la misma opción no repite el avatar; y ese avatar vuelve a posar con sus rasgos, no con los del pedido.
  await pedirVideoModelo({ ...pedido, elegida });
  const avatares = await listarAvatares();
  expect(avatares).toHaveLength(antes[1]! + 1);
  const otro = await pedirVideoModelo(PedidoModelo.parse({ avatar: avatares[0]!.id, genero: "hombre", tema: "verano", estilo: "anime" }));
  expect(await db.trabajo.findFirst({ where: { proyectoId: otro.id } })).toMatchObject({ payload: { pedido: { genero: "mujer", tema: "verano", estilo: "hiperreal", rasgos: { ojos: "verdes" } } } });
  expect(fs.readFileSync(path.join(dir, otro.slug, "build", "modelo", "retrato.png"))).toEqual(fs.readFileSync(tercera));
}, 120_000);

it("sólo posa quien salió de las listas de aquí y no tiene retoques con texto libre", async () => {
  const { descripcionModelo, personaDe } = await import("@/servicios/video-modelo");
  const como = { genero: "hombre", rasgos: { edad: "cuarentas", peinado: "corto" } } as const;
  const a = { origen: "descripcion" as const, estilo: "realista" as const, versiones: [] as { archivo: string; nota: string; fecha: string }[], descripcion: descripcionModelo({ ...como, tema: "urbana" }) };
  const con = (nota: string) => ({ ...a, versiones: [{ archivo: "version-1.png", nota, fecha: "" }] });
  expect(personaDe(a)).toEqual({ ...como, estilo: "realista" });
  expect(personaDe(con("Ampliar ×1.5"))).not.toBeNull();
  for (const mal of [con("más joven"), con("Ampliar ×2 y más joven"), { ...a, origen: "foto" as const }, { ...a, descripcion: "una niña" }, { ...a, descripcion: `${a.descripcion}, child` }]) expect(personaDe(mal)).toBeNull();
});
