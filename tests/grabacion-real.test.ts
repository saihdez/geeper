/** «Tu grabación, editada sola» de punta a punta con voz sintética y whisper, en procesador (GEEPER_PRUEBAS_REALES=1). */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pruebasReales } from "./ayudas/reales";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-grabacion-"));
process.env.GEEPER_DATA = dir;
process.env.GEEPER_DB = path.join(dir, "prueba.db");

const FRASES: [texto: string, pausa: number][] = [
  ["Hola a todos.", 0.3],
  ["Hoy te quiero contar", 0.9],
  ["Hoy te quiero contar cómo vender más por internet.", 2.5],
  ["Hay tres pasos muy fáciles.", 0.4],
  ["El primero es responder rápido a cada cliente.", 1.8],
  ["Escríbeme si te sirvió.", 0.5],
];

describe.skipIf(!pruebasReales)("una grabación con errores y pausas", () => {
  beforeAll(() => {
    execFileSync(path.join(process.cwd(), "node_modules", ".bin", "prisma"), ["db", "push"], { env: process.env, stdio: "ignore" });
  });
  afterAll(async () => {
    await (await import("@/lib/db")).db.$disconnect();
    if (!process.env.GRABACION_QUEDA) fs.rmSync(dir, { recursive: true, force: true });
  });

  it("queda más corta, sin la frase repetida, y conserva la entera", async () => {
    const { sintetizar } = await import("@/lib/voz");
    const { FFMPEG } = await import("@/lib/rutas");
    const { db } = await import("@/lib/db");
    const { palabrasEnLinea } = await import("@/lib/tomas");
    const { versionDeProyecto } = await import("@/lib/render");
    const { crearGrabacion } = await import("@/servicios/servicios");
    const { VIDEO_LIBRE } = await import("@/lib/video-libre");
    const { PedidoGrabacion } = await import("@/lib/grabacion-pedido");
    const { EJECUTORES } = await import("../worker/ejecutores");

    await Promise.all(FRASES.map(([texto], i) => sintetizar(texto, "em_alex", 1, path.join(dir, `f${i}.wav`), () => {})));
    const subidos = path.join(dir, "_subidos");
    fs.mkdirSync(subidos);
    const video = path.join(subidos, "00000000-hablando.mp4");
    // Acostado y en HLG, como graba un teléfono.
    execFileSync(FFMPEG, ["-v", "error", "-y", ...FRASES.flatMap((_, i) => ["-i", path.join(dir, `f${i}.wav`)]), "-f", "lavfi", "-i", "testsrc2=s=1280x720:r=30",
      "-filter_complex", `${FRASES.map(([, p], i) => `[${i}:a]aresample=48000,apad=pad_dur=${p}[a${i}]`).join(";")};${FRASES.map((_, i) => `[a${i}]`).join("")}concat=n=${FRASES.length}:v=0:a=1[a]`,
      "-map", `${FRASES.length}:v`, "-map", "[a]", "-shortest", "-c:v", "libx264", "-preset", "ultrafast", "-pix_fmt", "yuv420p",
      "-color_primaries", "bt2020", "-color_trc", "arib-std-b67", "-colorspace", "bt2020nc", video]);

    const { id } = await crearGrabacion(PedidoGrabacion.parse({ plantilla: VIDEO_LIBRE, titulo: "Vende más" }), video);
    const t = await db.trabajo.findFirstOrThrow({ where: { proyectoId: id } });
    expect(t).toMatchObject({ tipo: "grabacion.editar", usaGpu: false });
    const fila = await db.proyecto.findUniqueOrThrow({ where: { id } });
    const registro: string[] = [];
    const h = { dir: path.join(dir, fila.slug), log: (l: string) => registro.push(l), etapa: async () => {}, signal: new AbortController().signal };
    const { siguiente } = await EJECUTORES["grabacion.editar"](t as never, h as never);
    expect(siguiente?.tipo).toBe("render.entregar");

    const [entera, editada] = [await versionDeProyecto(id, 1), await versionDeProyecto(id, 2)];
    const texto = (p: typeof entera) => palabrasEnLinea(p.p).map((w) => w.texto).join(" ");
    expect(texto(entera).match(/quiero contar/gi)).toHaveLength(2);
    expect(texto(editada).match(/quiero contar/gi)).toHaveLength(1);
    expect(texto(editada)).toMatch(/Hola a todos.*responder rápido.*Escríbeme/i);
    expect(editada.p.origen.director).toMatchObject({ tomas: 1, sinEntender: [] });
    expect((editada.p.origen.director as { segundos: number }).segundos).toBeGreaterThan(3);
    expect(editada.p.textos.map((x) => x.texto)).toEqual(expect.arrayContaining(["Vende más", "3 pasos"]));
    const { probar } = await import("@/lib/media");
    expect((await probar(path.join(h.dir, "assets", "tramo.mp4"))).video?.color_transfer).toBe("bt709");
  }, 600_000);
});
