/** «One-shot»: el pedido, los ajustes de cada duración, la fila y retomar sin repetir (la tarjeta es de mentira). */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, expect, it, vi } from "vitest";
import { PLANTILLAS_INICIALES } from "@/lib/plantillas";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-one-shot-"));
process.env.GEEPER_DATA = dir;
process.env.GEEPER_DB = path.join(dir, "prueba.db");
const ffmpeg = (args: string[]) => execFileSync(process.env.GEEPER_FFMPEG ?? "ffmpeg", ["-v", "error", "-y", ...args]);

const g = vi.hoisted(() => ({ imagenes: [] as Record<string, unknown>[], planos: [] as Record<string, unknown>[], cortar: false, cortarEn: 0, video: "plano.mp4", listos: ["qwen2512", "flux3"] }));
vi.mock("@/lib/wan2gp", async (original) => ({
  ...(await original<typeof import("@/lib/wan2gp")>()),
  instalacionWan2gp: () => ({}),
  estadoModelos: () => Object.fromEntries(g.listos.map((id) => [id, "listo"])),
  generarImagenes: async (o: { ajustes: Record<string, unknown> }) => { g.imagenes.push(o.ajustes); return [path.join(dir, "foto.png")]; },
  generarPlano: async (o: { ajustes: Record<string, unknown> }) => {
    g.planos.push(o.ajustes);
    if (g.cortar || g.planos.length === g.cortarEn) throw new Error("se cortó");
    return path.join(dir, g.video);
  },
}));

const textos = { imagen: "Un faro\nal atardecer", movimiento: "La cámara avanza.\n\nLas olas rompen." };

beforeAll(async () => {
  execFileSync(path.join(process.cwd(), "node_modules", ".bin", "prisma"), ["db", "push"], { env: process.env, stdio: "ignore" });
  const { db } = await import("@/lib/db");
  const base = PLANTILLAS_INICIALES[0]!;
  await db.plantilla.create({ data: { slug: base.slug, nombre: base.nombre, datos: base.datos } });
  ffmpeg(["-f", "lavfi", "-i", "testsrc=s=720x1280:d=1", "-frames:v", "1", path.join(dir, "foto.png")]);
  ffmpeg(["-f", "lavfi", "-i", "testsrc=s=544x960:r=64:d=1", "-pix_fmt", "yuv420p", path.join(dir, "plano.mp4")]);
}, 60_000);

it("bastan los dos textos: sale vertical, de 5 s y sin música; lo que no existe se rechaza", async () => {
  const { PedidoOneShot } = await import("@/servicios/one-shot");
  // En una línea: Wan2GP haría un video por renglón.
  expect(PedidoOneShot.parse(textos)).toEqual({ imagen: "Un faro al atardecer", movimiento: "La cámara avanza. Las olas rompen.", formato: "9:16", segundos: 5 });
  for (const mal of [{ imagen: " " }, { movimiento: undefined }, { segundos: 20 }, { duracion: 4 }, { duracion: 3601 }, { duracion: 20.5 }, { duracion: NaN }, { animo: "otro" }]) expect(PedidoOneShot.safeParse({ ...textos, ...mal }).success).toBe(false);
});

it("5 s van en una pasada; 8 y 10 s, en dos que se continúan", async () => {
  const { ajustesLargo } = await import("@/servicios/one-shot");
  expect(ajustesLargo(5)).toEqual({});
  for (const [segundos, cuadros] of [[8, 129], [10, 157]] as const) {
    expect(ajustesLargo(segundos)).toMatchObject({ model_type: "i2v_2_2_svi2pro", video_length: cuadros, sliding_window_size: 81, sliding_window_overlap: 4 });
    expect((cuadros - 81) / (81 - 4)).toBeLessThanOrEqual(1);
  }
  const { pasadasOneShot } = await import("@/lib/one-shot");
  expect([5, 8, 10, 15, 30, 60].map(pasadasOneShot)).toEqual([1, 2, 2, 4, 7, 13]);
});

it("lo que pasa de un minuto va en tramos parejos que suman lo pedido, sin cuadros repetidos ni saltados", async () => {
  const { minutosOneShot, segundosDe, tramosOneShot } = await import("@/lib/one-shot");
  const { cuadrosTramo } = await import("@/servicios/one-shot");
  expect([5, 60, 61, 180, 600].map((s) => tramosOneShot(s).length)).toEqual([1, 1, 2, 3, 10]);
  for (const s of [61, 100, 181, 600, 3600]) {
    expect(tramosOneShot(s).reduce((a, b) => a + b)).toBe(s);
    expect(Math.max(...tramosOneShot(s))).toBeLessThanOrEqual(60);
  }
  // El segundo tramo empieza con los 65 cuadros de la cola: el primero nuevo es el 65.
  expect(cuadrosTramo(0, 60)).toEqual({ inicio: 1, fin: 3840, cola: 3776 });
  expect(cuadrosTramo(1, 60)).toEqual({ inicio: 65, fin: 3904, cola: 3840 });
  expect(minutosOneShot(60)).toBe(83);
  expect(["90", "90 segundos", "3 minutos", "1 min 30 s", "1:30", "1,5 min", "1 hora"].map(segundosDe)).toEqual([90, 90, 180, 90, 90, 90, 3600]);
  expect(segundosDe("mucho")).toBeNaN();
});

it("si se corta en el segundo tramo, al relanzar sólo hace ése y une un solo clip del largo pedido", async () => {
  const { leerProyecto } = await import("@/lib/almacen");
  const { crearOneShot, PedidoOneShot, pedirOneShot } = await import("@/servicios/one-shot");
  // Como lo entrega Wan2GP con RIFE x4: 64 por segundo, y alcanza para la cola del tramo anterior.
  ffmpeg(["-f", "lavfi", "-i", "testsrc=s=36x64:r=64:d=33", "-pix_fmt", "yuv420p", path.join(dir, "largo.mp4")]);
  const pedido = PedidoOneShot.parse({ ...textos, formato: "1:1", duracion: 61 });
  const p = await pedirOneShot(pedido);
  const base = path.join(dir, p.slug, "build", "one-shot");
  const ctx = { dir: path.join(dir, p.slug), log: () => {} };
  g.planos = [];
  g.video = "largo.mp4";
  g.cortarEn = 2;
  await expect(crearOneShot(ctx, p.id, pedido, "flux3", async () => {})).rejects.toThrow("se cortó");
  g.cortarEn = 0;
  expect(await crearOneShot(ctx, p.id, pedido, "flux3", async () => {})).toMatchObject({ tomas: 1 });
  g.video = "plano.mp4";
  expect(g.planos).toHaveLength(3);
  expect(g.planos[0]).toMatchObject({ image_prompt_type: "S", video_length: 31 * 16 + 1 });
  expect(g.planos[2]).toMatchObject({ image_prompt_type: "V", video_length: 30 * 16 + 1, video_source: path.join(base, "cola-1.mp4"), video_prompt_type: "KI", image_refs: [path.join(base, "imagen.png")] });
  const cuadros = execFileSync("ffprobe", ["-v", "error", "-count_frames", "-show_entries", "stream=nb_read_frames,r_frame_rate", "-of", "csv=p=0", path.join(base, "cola-1.mp4")], { encoding: "utf8" });
  expect(cuadros.trim()).toBe("16/1,17");
  expect((await leerProyecto(p.slug))!.assets["toma-e01"]!.duracion).toBeCloseTo(61, 0);
  g.planos = [];
  g.imagenes = [];
}, 120_000);

it("con música: una imagen con FLUX, un clip y la cadena; al relanzar no repite la imagen", async () => {
  const { db } = await import("@/lib/db");
  const { leerProyecto } = await import("@/lib/almacen");
  const { crearOneShot, PedidoOneShot, pedirOneShot } = await import("@/servicios/one-shot");
  const pedido = PedidoOneShot.parse({ ...textos, duracion: 60, animo: "calm" });
  const p = await pedirOneShot(pedido);
  expect(await db.trabajo.findFirst({ where: { proyectoId: p.id } })).toMatchObject({
    tipo: "oneshot.crear", motor: "mpt", usaGpu: true, payload: { pedido, modelo: "flux3", cadena: ["musica.generar", "render.entregar"] },
  });

  const ctx = { dir: path.join(dir, p.slug), log: () => {} };
  g.cortar = true;
  await expect(crearOneShot(ctx, p.id, pedido, "flux3", async () => {})).rejects.toThrow("se cortó");
  g.cortar = false;
  expect(await crearOneShot(ctx, p.id, pedido, "flux3", async () => {})).toMatchObject({ tomas: 1 });

  expect(g.imagenes).toHaveLength(1);
  expect(g.imagenes[0]).toMatchObject({ model_type: "flux3_klein", resolution: "896x1600" });
  expect(g.planos).toHaveLength(2);
  expect(g.planos[1]).toMatchObject({ model_type: "i2v_2_2_svi2pro", resolution: "544x960", video_length: 961, image_start: path.join(ctx.dir, "build", "one-shot", "imagen.png") });
  expect(g.planos[1]!.prompt).toMatch(/^La cámara avanza\. Las olas rompen\. One single continuous shot with no cuts/);

  const guardado = (await leerProyecto(p.slug))!;
  expect(Object.keys(guardado.escenas)).toHaveLength(1);
  // FLUX 3 no deja vender lo que hace: el control de calidad lo lee de aquí.
  expect(guardado.assets["toma-e01"]!.licencia).toMatch(/Wan 2\.2.*FLUX 3/);
  expect(await db.render.count({ where: { proyectoId: p.id } })).toBe(1);
}, 120_000);

it("sin música no sigue nada en la fila, y sin FLUX usa el modelo de imagen que haya", async () => {
  const { db } = await import("@/lib/db");
  const { PedidoOneShot, pedirOneShot } = await import("@/servicios/one-shot");
  g.listos = ["qwen2512"];
  const p = await pedirOneShot(PedidoOneShot.parse(textos));
  expect(await db.trabajo.findFirst({ where: { proyectoId: p.id } })).toMatchObject({ payload: { modelo: "qwen2512", cadena: [] } });
});

it("con un avatar la imagen sale de su retrato, aunque después se borre; el de una foto se rechaza sin crear nada", async () => {
  const { db } = await import("@/lib/db");
  const { leerProyecto } = await import("@/lib/almacen");
  const { dirAvatar } = await import("@/lib/avatares");
  const { crearOneShot, PedidoOneShot, PersonaOneShot, pedirOneShot } = await import("@/servicios/one-shot");
  const avatar = { nombre: "Sofía", descripcion: "x", estilo: "anime", creado: "", actualizado: "", licencia: "licencia del retrato" };
  for (const [id, origen] of [["sofia-1", "descripcion"], ["yo-1", "foto"]] as const) {
    fs.mkdirSync(dirAvatar(id), { recursive: true });
    fs.writeFileSync(path.join(dirAvatar(id), "avatar.json"), JSON.stringify({ ...avatar, id, origen }));
    fs.copyFileSync(path.join(dir, "foto.png"), path.join(dirAvatar(id), "retrato.png"));
  }
  const antes = await db.proyecto.count();
  await expect(pedirOneShot(PedidoOneShot.parse({ ...textos, avatar: "yo-1" }))).rejects.toThrow("salió de una foto");
  expect(await db.proyecto.count()).toBe(antes);

  const pedido = PedidoOneShot.parse({ ...textos, avatar: "sofia-1" });
  const p = await pedirOneShot(pedido);
  fs.rmSync(dirAvatar("sofia-1"), { recursive: true });
  const { payload } = (await db.trabajo.findFirst({ where: { proyectoId: p.id } }))!;
  const persona = PersonaOneShot.parse((payload as { persona: unknown }).persona);
  const ctx = { dir: path.join(dir, p.slug), log: () => {} };
  await crearOneShot(ctx, p.id, pedido, "flux3", async () => {}, persona);
  expect(g.imagenes.at(-1)).toMatchObject({ model_type: "qwen_image_edit_plus2_20B", resolution: "720x1280", image_refs: [path.join(ctx.dir, "build", "one-shot", "persona.png")] });
  expect(g.planos.at(-1)!.prompt).toContain("keep the same art style");
  const licencia = (await leerProyecto(p.slug))!.assets["toma-e01"]!.licencia;
  expect(licencia).toContain("licencia del retrato");
  expect(licencia).not.toContain("FLUX");
}, 120_000);

it("un producto guardado sale en la escena, solo o junto al personaje", async () => {
  const { db } = await import("@/lib/db");
  const { crearElemento, ElementoNuevo } = await import("@/servicios/elementos");
  const { guardarMedio } = await import("@/servicios/artcraft-motor/medios");
  const { crearOneShot, PedidoOneShot, pedirOneShot } = await import("@/servicios/one-shot");
  const { token } = await guardarMedio({ ruta: path.join(dir, "foto.png") }, { origen: "subido" });
  const e = await crearElemento(ElementoNuevo.parse({ tipo: "producto", nombre: "Taza", fotos: [token] }));
  const pedido = PedidoOneShot.parse({ ...textos, elementos: [e.id] });
  const p = await pedirOneShot(pedido);
  const { elementos } = (await db.trabajo.findFirst({ where: { proyectoId: p.id } }))!.payload as unknown as { elementos: Parameters<typeof crearOneShot>[6] };
  const ctx = { dir: path.join(dir, p.slug), log: () => {} };
  await crearOneShot(ctx, p.id, pedido, "flux3", async () => {}, undefined, elementos);
  expect(g.imagenes.at(-1)).toMatchObject({ model_type: "qwen_image_edit_plus2_20B", image_refs: [path.join(ctx.dir, "build", "one-shot", "elemento-1.png")] });
  expect(g.imagenes.at(-1)!.prompt).toContain('Picture 1 shows the product "Taza"');
}, 120_000);
