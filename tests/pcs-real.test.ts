/**
 * «Computadoras» de punta a punta: dos Geeper en este equipo, cada uno con sus datos, su base y su worker, que se unen
 * con un código y se reparten renders de verdad. No usa Tailscale ni la tarjeta (candado falso).
 *   GEEPER_PRUEBAS_REALES=1 pnpm exec vitest run tests/pcs-real.test.ts
 */
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { proyectoDePrueba } from "./fixtures";
import { pruebasReales } from "./ayudas/reales";
import { sha256Archivo } from "@/lib/archivos";
import { PLANTILLAS_INICIALES } from "@/lib/plantillas";
import { FFMPEG } from "@/lib/rutas";

const raiz = fs.mkdtempSync(path.join(os.tmpdir(), "geeper-pcs-"));
const PUERTOS = { a: 3391, b: 3392 };
type Pc = keyof typeof PUERTOS;
const entorno = (pc: Pc): Record<string, string> => ({
  GEEPER_DATA: path.join(raiz, pc, "datos"), GEEPER_DB: path.join(raiz, pc, "base.db"), GPU_LOCK: path.join(raiz, pc, "gpu.lock"),
  GEEPER_PCS_PUERTO: String(PUERTOS[pc]), GEEPER_PCS_VECINAS: `127.0.0.1:${PUERTOS[pc === "a" ? "b" : "a"]}`, GEEPER_PCS_NOMBRE: pc === "a" ? "Casa" : "Oficina", GEEPER_PCS_SIN_RED_MS: "5000",
});
Object.assign(process.env, entorno("a"));

/** Lo que haría la pantalla de esa PC. */
async function como<T>(pc: Pc, hacer: (m: typeof import("@/servicios/pcs/equipo")) => Promise<T> | T): Promise<T> {
  const m = await import("@/servicios/pcs/equipo");
  Object.assign(process.env, entorno(pc));
  try {
    return await hacer(m);
  } finally {
    Object.assign(process.env, entorno("a"));
  }
}

const salidas: Record<Pc, string> = { a: "", b: "" };
const workers: Partial<Record<Pc, ChildProcess>> = {};
function encender(pc: Pc): void {
  const env: NodeJS.ProcessEnv = { ...process.env, ...entorno(pc) };
  delete env.GPU_LOCK_ACTIVE;
  const h = spawn(process.execPath, ["--import", "tsx", "worker/index.ts"], { env, stdio: ["ignore", "pipe", "pipe"] });
  for (const s of [h.stdout, h.stderr]) s.on("data", (d: Buffer) => (salidas[pc] += d.toString()));
  workers[pc] = h;
}

async function hasta<T>(que: string, mirar: () => Promise<T | null | undefined | false> | T | null | undefined | false, ms = 60_000): Promise<T> {
  const limite = Date.now() + ms;
  for (;;) {
    const r = await mirar();
    if (r) return r;
    if (Date.now() > limite) throw new Error(`No pasó: ${que}\n— A —\n${salidas.a}\n— B —\n${salidas.b}`);
    await new Promise((ok) => setTimeout(ok, 200));
  }
}

const base = async () => (await import("@/lib/db")).db;
const trabajo = async (id: string) => (await base()).trabajo.findUniqueOrThrow({ where: { id } });

async function crearVideo(slug: string): Promise<string> {
  const { encolar } = await import("@/lib/cola");
  const db = await base();
  const dir = path.join(entorno("a").GEEPER_DATA!, slug);
  fs.mkdirSync(path.join(dir, "assets"), { recursive: true });
  const p = { ...proyectoDePrueba(), nombre: slug };
  // Una sola escena: alcanza para probar el ida y vuelta.
  p.escenas = { e01: p.escenas.e01! };
  for (const x of p.pistas) x.clips = x.clips.slice(0, 1);
  for (const a of Object.values(p.assets)) {
    fs.copyFileSync(path.join(raiz, path.basename(a.ruta)), path.join(dir, a.ruta));
    a.hash = await sha256Archivo(path.join(dir, a.ruta));
  }
  const fila = await db.proyecto.create({ data: { slug, nombre: slug, tema: "t", formato: "9:16", plantilla: p.plantilla, versionActual: 1 } });
  await db.version.create({ data: { proyectoId: fila.id, numero: 1, nota: "", hash: "", json: JSON.stringify(p) } });
  return (await encolar(fila.id, "render.entregar", { version: 1 })).id;
}

describe.skipIf(!pruebasReales || process.platform === "win32")("dos computadoras", () => {
  beforeAll(async () => {
    const ff = (...args: string[]) => execFileSync(FFMPEG, ["-v", "error", "-y", ...args]);
    ff("-f", "lavfi", "-i", "sine=f=300:d=9", path.join(raiz, "voz.mp3"));
    for (const i of [1, 2, 3]) ff("-f", "lavfi", "-i", `testsrc2=s=540x960:r=30:d=6,hue=h=${i * 90}`, "-pix_fmt", "yuv420p", path.join(raiz, `clip-0${i}.mp4`));
    for (const pc of ["a", "b"] as const) {
      fs.mkdirSync(entorno(pc).GEEPER_DATA!, { recursive: true });
      execFileSync(path.join(process.cwd(), "node_modules", ".bin", "prisma"), ["db", "push"], { env: { ...process.env, ...entorno(pc) }, stdio: "ignore" });
    }
    for (const p of PLANTILLAS_INICIALES) await (await base()).plantilla.create({ data: p as never });
    encender("a");
    encender("b");
    for (const pc of ["a", "b"] as const) await como(pc, async (m) => { await m.activar(); m.ajustar({ juntar: false }); });
  }, 120_000);

  afterAll(async () => {
    await Promise.all(Object.values(workers).map((h) => new Promise((ok) => { if (h.exitCode !== null || h.signalCode) return ok(null); h.once("exit", ok); h.kill("SIGTERM"); })));
    fs.rmSync(raiz, { recursive: true, force: true });
  }, 30_000);

  it("se unen con el código, y con uno malo no", async () => {
    const otra = await hasta("B ve a A", () => como("b", async (m) => (await m.estadoPcs()).encontradas[0]));
    const { codigo } = await como("a", (m) => m.pedirCodigo());
    await expect(como("b", (m) => m.unirse(otra.id, codigo === "000000" ? "000001" : "000000"))).rejects.toThrow("El código no es correcto");
    await como("b", (m) => m.unirse(otra.id, codigo));
    expect((await como("a", (m) => m.estadoPcs())).equipo).toMatchObject([{ nombre: "Oficina", enLinea: true, porQueNo: null }]);
    expect((await como("b", (m) => m.estadoPcs())).equipo).toMatchObject([{ nombre: "Casa", enLinea: true }]);
  });

  it("con la misma cuenta se unen solas, sin código", async () => {
    const clave = (pc: Pc) => (JSON.parse(fs.readFileSync(path.join(entorno(pc).GEEPER_DATA!, "_computadoras", "equipo.json"), "utf8")) as { clave: string }).clave;
    await como("a", (m) => m.ajustar({ juntar: true }));
    await como("b", async (m) => { await m.salir(); await m.activar(); });
    const deA = clave("a");
    expect(clave("b")).not.toBe(deA);
    await hasta("B entra sola al equipo de A", () => clave("b") === deA, 30_000);
    await hasta("A la ve lista", async () => (await como("a", (m) => m.estadoPcs())).equipo.some((p) => p.nombre === "Oficina" && p.enLinea && p.porQueNo === null));
  }, 60_000);

  it("el segundo video se hace en la otra y vuelve entero", async () => {
    const ids = [await crearVideo("uno"), await crearVideo("dos")];
    const filas = await hasta("los dos renders", async () => {
      const f = await Promise.all(ids.map(trabajo));
      for (const t of f) if (["fallido", "interrumpido"].includes(t.estado)) throw new Error(`${t.estado}: ${t.error}\n${salidas.a}\n${salidas.b}`);
      return f.every((t) => t.estado === "hecho") && f;
    }, 170_000);
    const [aqui, alla] = filas.map((t) => t.resultado as { pc?: { nombre: string }; renderId: string; ruta: string });
    expect(aqui!.pc).toBeUndefined();
    expect(alla!.pc?.nombre).toBe("Oficina");
    const r = await (await base()).render.findUniqueOrThrow({ where: { id: alla!.renderId }, include: { proyecto: true } });
    const dir = path.join(entorno("a").GEEPER_DATA!, "dos");
    expect(r).toMatchObject({ versionNumero: 1, trabajoId: ids[1], proyecto: { slug: "dos" } });
    if (r.hash) expect(await sha256Archivo(path.join(dir, r.ruta))).toBe(r.hash);
    const qc = r.informeQc as { entrega: { plantilla: string }; archivo: string; hojaContacto: string | null; fotogramas: { ruta: string }[] };
    expect(qc.entrega.plantilla).toBe("gta-vi-shorts");
    for (const f of [r.ruta, qc.archivo, qc.hojaContacto, ...qc.fotogramas.map((x) => x.ruta)]) expect(fs.existsSync(path.join(dir, f!)), f!).toBe(true);
    // Las dos piezas miden lo mismo con el QC del que las hizo.
    const local = await (await base()).render.findUniqueOrThrow({ where: { id: aqui!.renderId } });
    expect(r.estado).toBe(local.estado);
    // En la otra no queda nada del video, salvo los archivos recibidos.
    await hasta("B limpió", () => fs.readdirSync(path.join(entorno("b").GEEPER_DATA!, "_computadoras", "taller", "trabajos")).length === 0);
    expect(fs.existsSync(path.join(entorno("b").GEEPER_DATA!, "dos"))).toBe(false);
  }, 180_000);

  it("si la otra se apaga a mitad queda interrumpido; al cancelar, la otra para", async () => {
    const ids = [await crearVideo("tres"), await crearVideo("cuatro"), await crearVideo("cinco")];
    const enB = () => hasta("uno corriendo en B", async () => (await Promise.all(ids.map(trabajo))).find((t) => t.estado === "corriendo" && t.etapa.startsWith("Oficina: ")));
    const { cancelar } = await import("@/lib/cola");
    const primero = await enB();
    await cancelar(primero.id);
    const taller = path.join(entorno("b").GEEPER_DATA!, "_computadoras", "taller", "trabajos");
    await hasta("B dejó el cancelado", () => !fs.existsSync(path.join(taller, primero.id)), 20_000);
    const segundo = await enB();
    expect(segundo.id).not.toBe(primero.id);
    workers.b!.kill("SIGKILL");
    const fin = await hasta("queda interrumpido", async () => { const t = await trabajo(segundo.id); return t.estado !== "corriendo" && t; }, 40_000);
    expect(fin).toMatchObject({ estado: "interrumpido", error: "Interrumpido: Oficina dejó de responder a mitad del trabajo. Relánzalo cuando quieras." });
    for (const id of ids) await cancelar(id).catch(() => undefined);
  }, 180_000);
});
