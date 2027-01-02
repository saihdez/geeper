/**
 * Hace un trabajo de otra PC (lo lanza pcs-puerta.ts en su propio proceso). GEEPER_DATA y GEEPER_DB ya apuntan a una
 * carpeta y una base de usar y tirar: el ejecutor es el de siempre y no sabe que el video no es de aquí. La tarjeta sí es
 * la de esta PC, con su candado de siempre (gpu.ts).
 */
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { sha256Archivo } from "@/lib/archivos";
import type { TipoTrabajo } from "@/lib/cola";
import { db } from "@/lib/db";
import { Encargo, type ArchivoAjeno, type ResultadoEncargo } from "@/lib/pcs";
import { enTrabajo } from "@/lib/proceso";
import type { ResultadoRender } from "@/lib/render";
import { dirDatos, dirProyecto } from "@/lib/rutas";
import { EJECUTORES } from "./ejecutores";

/** La plantilla llega entera: con este nombre no se confunde con el estilo de un negocio de esta PC. */
const PLANTILLA = "de-otra-pc";
const PROYECTO = "video";

const decir = (m: unknown) => new Promise<void>((ok) => (process.send ? process.send(m, () => ok()) : ok()));
const conBarras = (r: string) => r.split("\\").join("/");

/** Las rutas que van dentro del informe, con «/» aunque esta PC sea Windows. */
function informeConBarras(x: unknown): unknown {
  if (Array.isArray(x)) return x.map(informeConBarras);
  if (typeof x !== "object" || x === null) return x;
  return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, typeof v === "string" && ["ruta", "archivo", "hojaContacto", "master"].includes(k) ? conBarras(v) : informeConBarras(v)]));
}

async function preparar(dir: string): Promise<Encargo> {
  const { encargo: x, esquema } = z.object({ encargo: Encargo, esquema: z.array(z.string()) }).parse(JSON.parse(await fs.readFile(path.join(dir, "encargo.json"), "utf8")));
  for (const sql of esquema) await db.$executeRawUnsafe(sql);
  const datos = x.plantilla.datos as { marca?: Record<string, unknown> };
  if (x.logo) {
    // El único lugar de donde el compilador acepta un logo (plantillas-rutas.ts).
    const logo = path.join(dirDatos(), "plantillas", path.posix.basename(x.logo.ruta));
    await fs.mkdir(path.dirname(logo), { recursive: true });
    await fs.rename(path.join(dir, "recibido", ...x.logo.ruta.split("/")), logo);
    datos.marca = { ...datos.marca, logo };
  }
  await fs.mkdir(dirDatos(), { recursive: true });
  await fs.rename(path.join(dir, "recibido"), dirProyecto(PROYECTO)).catch(() => fs.mkdir(dirProyecto(PROYECTO), { recursive: true }));
  const json = { ...(JSON.parse(x.proyecto) as Record<string, unknown>), plantilla: PLANTILLA };
  await db.plantilla.create({ data: { slug: PLANTILLA, nombre: x.plantilla.nombre, datos: datos as object } });
  const p = await db.proyecto.create({ data: { id: PROYECTO, slug: PROYECTO, nombre: x.nombre, tema: "", formato: x.formato, plantilla: PLANTILLA, versionActual: x.version } });
  await db.version.create({ data: { proyectoId: p.id, numero: x.version, nota: "", hash: "", json: JSON.stringify(json) } });
  return x;
}

async function archivosDe(base: string, carpeta: string): Promise<ArchivoAjeno[]> {
  const lista = await fs.readdir(path.join(base, carpeta), { recursive: true, withFileTypes: true });
  return Promise.all(lista.filter((f) => f.isFile()).map(async (f) => {
    const abs = path.join(f.parentPath, f.name);
    return { ruta: conBarras(path.relative(base, abs)), sha: await sha256Archivo(abs), bytes: (await fs.stat(abs)).size };
  }));
}

async function hacer(dir: string, signal: AbortSignal): Promise<ResultadoEncargo> {
  const x = await preparar(dir);
  const base = dirProyecto(PROYECTO);
  const salida = await enTrabajo(signal, () => EJECUTORES[x.tipo as TipoTrabajo](
    { id: x.id, tipo: x.tipo, proyectoId: PROYECTO, payload: { version: x.version } },
    { dir: base, signal, log: (linea) => void decir({ linea }), etapa: (etapa, progreso) => decir({ etapa, progreso }) },
  ));
  const r = await db.render.findFirstOrThrow({ where: { trabajoId: x.id } });
  const archivos = await archivosDe(base, "renders");
  await fs.mkdir(path.join(dir, "salida"), { recursive: true });
  await fs.rename(path.join(base, "renders"), path.join(dir, "salida", "renders"));
  return {
    render: {
      id: r.id, perfil: r.perfil, ruta: conBarras(r.ruta), estado: r.estado === "aprobado" ? "aprobado" : "rechazado",
      informeQc: informeConBarras(r.informeQc) as Record<string, unknown>, hash: r.hash, duracion: r.duracion ?? 0, segundos: r.segundos ?? 0,
    },
    gpu: (salida.resultado as ResultadoRender).gpu,
    archivos,
  };
}

export async function correrTaller(dir: string): Promise<void> {
  const ctrl = new AbortController();
  process.on("message", (m) => { if (m === "parar") ctrl.abort(); });
  // Se cerró el Geeper que lo lanzó: nadie va a recoger el resultado.
  process.on("disconnect", () => ctrl.abort());
  try {
    await decir({ resultado: await hacer(dir, ctrl.signal) });
    process.exitCode = 0;
  } catch (e) {
    await decir({ linea: e instanceof Error ? (e.stack ?? e.message) : String(e), error: e instanceof Error ? e.message : String(e) });
    process.exitCode = 1;
  }
  await db.$disconnect().catch(() => undefined);
  process.exit();
}
