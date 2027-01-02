/**
 * «Mis creaciones de Geeper»: una carpeta de la persona con una copia de todo lo terminado, ordenada en
 * <marca>/<tipo>/<fecha y nombre>. Sale de la Biblioteca. Los originales siguen en la carpeta de datos.
 *
 * Es de la persona: lo que ella borra o mueve no vuelve, lo que cambia no se pisa (la versión nueva queda al
 * lado) y lo que se quita de Geeper no se quita de aquí. Se enciende con su «sí» (al inicio o en Configuración).
 */
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { escribirAtomico, rutaTemporal } from "@/lib/archivos";
import { rutaRetrato } from "@/lib/avatares";
import { db } from "@/lib/db";
import { abrirCarpeta, LUGAR } from "@/lib/explorador";
import { dirInvitacion } from "@/lib/invitaciones/construir";
import { correr } from "@/lib/proceso";
import { dirDatos, dirProyecto } from "@/lib/rutas";
import { listarMedios, rutaArchivo } from "./artcraft-motor/medios";
import { CATEGORIAS, listarBiblioteca, type ElementoBiblioteca } from "./biblioteca";
import { archivosCorrida3d, listarCorridas3d } from "./escenas3d";
import { dirWeb } from "./webs/disco";

const NOMBRE = "Mis creaciones de Geeper";
const SIN_MARCA = "Sin marca";
/** Con menos libre que esto no se copia nada: el disco lleno frena toda la computadora. */
const LIBRE_MINIMO = 10e9;
const CANDADO_VIEJO_MS = 10 * 60_000;

const Copia = z.object({ firma: z.string(), ruta: z.string(), firmaCopia: z.string() });
const Estado = z.object({ activa: z.boolean(), pospuesta: z.boolean().default(false), aviso: z.string().nullable().default(null), copias: z.record(z.string(), Copia) });
export type EstadoCarpeta = z.infer<typeof Estado>;

const rutaEstado = () => path.join(dirDatos(), "mi-carpeta.json");

export async function leerEstado(): Promise<EstadoCarpeta> {
  const texto = await fs.readFile(rutaEstado(), "utf8").catch(() => null);
  return texto === null ? { activa: false, pospuesta: false, aviso: null, copias: {} } : Estado.parse(JSON.parse(texto));
}
const guardarEstado = (e: EstadoCarpeta) => escribirAtomico(rutaEstado(), JSON.stringify(e, null, 2));

/**
 * Documentos, salvo que se suba a la nube (OneDrive lo hace por defecto en muchos Windows): entonces la carpeta de
 * la persona. Lo creado puede tener datos de clientes y no sale de la computadora sin que ella lo decida (función pura).
 */
export const fueraDeLaNube = (documentos: string, personal: string): string => (documentos.split(/[\\/]/).some((p) => /^onedrive\b/i.test(p)) ? personal : documentos);

let lugar: Promise<string> | null = null;
/** Dónde va la carpeta; desde WSL, en el disco de Windows. */
function dirLugar(): Promise<string> {
  lugar ??= (async () => {
    if (LUGAR !== "wsl") return fueraDeLaNube(process.env.GEEPER_DOCUMENTOS ?? path.join(os.homedir(), "Documents"), os.homedir());
    const r = await correr("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "[Console]::OutputEncoding=[Text.Encoding]::UTF8;[Environment]::GetFolderPath('MyDocuments');$env:USERPROFILE"], { timeout: 30_000, signal: null });
    const [documentos, personal] = r.stdout.trim().split(/\r?\n/);
    return (await correr("wslpath", ["-u", fueraDeLaNube(documentos!, personal!)], { signal: null })).stdout.trim();
  })();
  lugar.catch(() => (lugar = null));
  return lugar;
}
export const dirMiCarpeta = async () => process.env.GEEPER_MI_CARPETA ?? path.join(await dirLugar(), NOMBRE);

/** Un nombre que valga en Windows, macOS y Linux (función pura). */
export function nombreSeguro(t: string): string {
  const limpio = t.replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 70).replace(/^[. ]+|[. ]+$/g, "");
  return !limpio ? "Sin nombre" : /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(limpio) ? `_${limpio}` : limpio;
}

/** Algo terminado: un archivo, o una carpeta (una web, una invitación). */
export interface Pieza { clave: string; origen: string; marca?: string; tipo: string; titulo: string; fecha: string }

/** Tamaño y fecha de un archivo, o de todo lo que hay en una carpeta; null si no está. */
async function firmaDe(ruta: string): Promise<string | null> {
  const st = await fs.stat(ruta).catch(() => null);
  if (!st) return null;
  if (!st.isDirectory()) return `${st.size}:${Math.floor(st.mtimeMs)}`;
  let [n, bytes, ultimo] = [0, 0, 0];
  for (const e of await fs.readdir(ruta, { recursive: true, withFileTypes: true })) {
    if (!e.isFile()) continue;
    const s = await fs.stat(path.join(e.parentPath, e.name));
    n++;
    bytes += s.size;
    ultimo = Math.max(ultimo, Math.floor(s.mtimeMs));
  }
  return n ? `${bytes}:${ultimo}:${n}` : null;
}

function libre(base: string, dir: string, nombre: string, ext: string): string {
  for (let i = 1; ; i++) {
    const rel = path.join(dir, `${nombre}${i > 1 ? ` (${i})` : ""}${ext}`);
    if (!existsSync(path.join(base, rel))) return rel;
  }
}

/** Pone al día la carpeta `base` con `piezas` y devuelve lo copiado. `alCopiar` guarda el avance tras cada una. */
export async function ordenarEn(base: string, piezas: Pieza[], copias: EstadoCarpeta["copias"], alCopiar: () => Promise<void> = async () => {}): Promise<{ copiadas: number; sinEspacio: boolean }> {
  let copiadas = 0;
  for (const p of piezas) {
    const firma = await firmaDe(p.origen);
    if (!firma) continue;
    const dir = path.join(nombreSeguro(p.marca ?? SIN_MARCA), nombreSeguro(p.tipo));
    const antes = copias[p.clave];
    const ext = path.extname(p.origen);
    if (antes?.firma === firma) {
      // Cambió de marca: se muda con ella, si sigue donde Geeper la dejó.
      if (path.dirname(antes.ruta) !== dir && existsSync(path.join(base, antes.ruta))) {
        await fs.mkdir(path.join(base, dir), { recursive: true });
        const ruta = libre(base, dir, path.basename(antes.ruta, ext), ext);
        await fs.rename(path.join(base, antes.ruta), path.join(base, ruta));
        copias[p.clave] = { ...antes, ruta };
        await alCopiar();
      }
      continue;
    }
    await fs.mkdir(path.join(base, dir), { recursive: true });
    const disco = await fs.statfs(base);
    if (disco.bavail * disco.bsize - Number(firma.split(":")[0]) < LIBRE_MINIMO) return { copiadas, sinEspacio: true };
    const intacta = !!antes && (await firmaDe(path.join(base, antes.ruta))) === antes.firmaCopia;
    const ruta = intacta ? antes.ruta : libre(base, dir, `${p.fecha.slice(0, 10)} ${nombreSeguro(p.titulo)}`, ext);
    const destino = path.join(base, ruta);
    const tmp = rutaTemporal(destino);
    try {
      await fs.cp(p.origen, tmp, { recursive: true });
      // Sólo se reemplaza la copia que hizo Geeper y que nadie tocó.
      if (intacta) await fs.rm(destino, { recursive: true });
      await fs.rename(tmp, destino);
    } finally {
      await fs.rm(tmp, { recursive: true, force: true });
    }
    copias[p.clave] = { firma, ruta, firmaCopia: (await firmaDe(destino))! };
    copiadas++;
    await alCopiar();
  }
  return { copiadas, sinEspacio: false };
}

/** El archivo terminado de cada cosa de la Biblioteca. Los tableros y los videos largos de Clips no son un resultado. */
async function piezasDeBiblioteca(): Promise<Pieza[]> {
  const { elementos } = await listarBiblioteca();
  const [medios, corridas, renders] = await Promise.all([
    listarMedios().then((l) => new Map(l.map((m) => [m.token, m]))),
    listarCorridas3d().then((l) => new Map(l.map((c) => [c.id, c]))),
    db.render.findMany({ where: { estado: { not: "rechazado" } }, orderBy: { creado: "asc" }, select: { ruta: true, proyecto: { select: { id: true, slug: true } } } })
      .then((l) => new Map(l.map((r) => [r.proyecto.id, path.join(dirProyecto(r.proyecto.slug), r.ruta)]))),
  ]);
  const origenes = (e: ElementoBiblioteca): string[] => {
    const id = e.clave.slice(e.clave.indexOf(":") + 1);
    switch (e.clave.split(":")[0]) {
      case "medio": return medios.has(id) ? [rutaArchivo(medios.get(id)!)] : [];
      case "videos": return renders.has(id) ? [renders.get(id)!] : [];
      case "3d": {
        const f = corridas.has(id) ? archivosCorrida3d(corridas.get(id)!) : null;
        return [f?.video, f?.imagen].flatMap((r) => (r ? [path.join(dirDatos(), r)] : []));
      }
      case "avatares": return [rutaRetrato(id)];
      case "invitaciones": return [path.join(dirInvitacion(id), "publicar")];
      case "webs": return [path.join(dirWeb(id), "sitio")];
      default: return [];
    }
  };
  const tipos = new Map<string, string>(CATEGORIAS.map((c) => [c.id, c.titulo]));
  return elementos.flatMap((e) => origenes(e).map((origen) => ({
    clave: `${e.clave}|${path.extname(origen)}`, origen, marca: e.negocio, tipo: tipos.get(e.categoria)!, titulo: e.titulo, fecha: e.fecha,
  })));
}

/** La web y el worker ordenan la misma carpeta: uno a la vez. */
async function conCandado(fn: () => Promise<void>): Promise<void> {
  const candado = `${rutaEstado()}.lock`;
  const st = await fs.stat(candado).catch(() => null);
  if (st && Date.now() - st.mtimeMs > CANDADO_VIEJO_MS) await fs.rm(candado, { force: true });
  try {
    await (await fs.open(candado, "wx")).close();
  } catch {
    return;
  }
  const vivo = setInterval(() => void fs.utimes(candado, new Date(), new Date()).catch(() => {}), 60_000);
  try {
    await fn();
  } finally {
    clearInterval(vivo);
    await fs.rm(candado, { force: true });
  }
}

/** Copia lo nuevo a la carpeta, si está encendida. */
export async function ordenarMiCarpeta(): Promise<void> {
  if (!(await leerEstado()).activa) return;
  await conCandado(async () => {
    const e = await leerEstado();
    // Apagarla a mitad de una copia tiene que valer: del disco se toma `activa`; de aquí, las copias.
    const guardar = async () => guardarEstado({ ...(await leerEstado()), copias: e.copias, aviso: e.aviso });
    const { sinEspacio } = await ordenarEn(await dirMiCarpeta(), await piezasDeBiblioteca(), e.copias, guardar);
    const aviso = sinEspacio ? "Queda poco espacio en el disco: tu carpeta dejó de recibir copias nuevas." : null;
    if (aviso !== e.aviso) {
      e.aviso = aviso;
      await guardar();
    }
  });
}

export async function prepararMiCarpeta(): Promise<void> {
  await fs.mkdir(await dirMiCarpeta(), { recursive: true });
  await guardarEstado({ ...(await leerEstado()), activa: true, pospuesta: false });
}
export const posponerMiCarpeta = async () => guardarEstado({ ...(await leerEstado()), pospuesta: true });
/** Deja de copiar; lo que ya está en la carpeta se queda. */
export const apagarMiCarpeta = async () => guardarEstado({ ...(await leerEstado()), activa: false, pospuesta: true });

export async function abrirMiCarpeta(): Promise<void> {
  const dir = await dirMiCarpeta();
  await fs.mkdir(dir, { recursive: true });
  await abrirCarpeta(dir);
}
