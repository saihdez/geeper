/** Lo que la persona descargó de su cuenta de Firefly (src/lib/firefly.ts): se busca en Descargas y se pone en su escena. */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { describirAsset, guardarEncima, leerGuardado, registrarAssetsEnDb } from "@/lib/almacen";
import { sha256Archivo } from "@/lib/archivos";
import { PISTA_EFECTOS, VOLUMEN_EFECTO } from "@/lib/audio-libre";
import { conFocos } from "@/lib/caras";
import { aplicarEdicion, reemplazarVisual, registrarAsset } from "@/lib/ediciones";
import { EXT_FIREFLY } from "@/lib/firefly";
import { escenasEnLinea } from "@/lib/linea";
import { correr } from "@/lib/proceso";
import { LUGAR } from "@/lib/explorador";
import { conVida } from "@/lib/con-vida";
import type { ProyectoAbierto } from "./medios-libres";

const MAX_BYTES = 2 * 1024 ** 3;
const MAX_LISTA = 6;
const LICENCIA = "uso personal: hecho por la persona con su cuenta de Adobe Firefly; vale la licencia del modelo que eligió allí";

let lugar: Promise<string> | null = null;
/** La carpeta Descargas; desde WSL, la de Windows aunque la hayan movido de disco. */
function dirDescargas(): Promise<string> {
  if (process.env.GEEPER_DESCARGAS) return Promise.resolve(process.env.GEEPER_DESCARGAS);
  lugar ??= (async () => {
    if (LUGAR !== "wsl") return path.join(os.homedir(), "Downloads");
    const r = await correr("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "[Console]::OutputEncoding=[Text.Encoding]::UTF8;(New-Object -ComObject Shell.Application).NameSpace('shell:Downloads').Self.Path"], { timeout: 30_000, signal: null });
    return (await correr("wslpath", ["-u", r.stdout.trim()], { signal: null })).stdout.trim();
  })();
  lugar.catch(() => (lugar = null));
  return lugar;
}

type Tipo = (typeof EXT_FIREFLY)[keyof typeof EXT_FIREFLY];
const tipoDe = (nombre: string): Tipo | undefined => EXT_FIREFLY[path.extname(nombre).toLowerCase() as keyof typeof EXT_FIREFLY];

export interface Descarga { nombre: string; tipo: Tipo; cuando: number }

/** Las fotos, videos y sonidos que llegaron a Descargas desde `desde`, del más nuevo al más viejo. Sólo nombres. */
export async function descargasNuevas(desde: number): Promise<Descarga[]> {
  const dir = await dirDescargas();
  const nuevas: Descarga[] = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const tipo = e.isFile() && tipoDe(e.name);
    if (!tipo) continue;
    const st = await fs.stat(path.join(dir, e.name)).catch(() => null);
    // Algunos navegadores le dejan al archivo la fecha del servidor: vale la de cuando llegó.
    const cuando = st ? Math.max(st.mtimeMs, st.birthtimeMs) : 0;
    if (st && st.size > 0 && cuando >= desde) nuevas.push({ nombre: e.name, tipo, cuando });
  }
  return nuevas.sort((a, b) => b.cuando - a.cuando).slice(0, MAX_LISTA);
}

export const PedidoDescarga = z.object({ escena: z.string().min(1), nombre: z.string().min(1).max(300), desde: z.number().int().min(0) });

/** Copia la descarga al video y la pone en su escena; un sonido entra como efecto donde empieza la escena. */
export async function ponerDescarga(v: ProyectoAbierto, pedido: z.infer<typeof PedidoDescarga>, log: (l: string) => void): Promise<number> {
  const es = escenasEnLinea(v.p).find((x) => x.escena.id === pedido.escena);
  if (!es) throw new Error("Esa escena ya no está en el video.");
  // Sólo lo que la lista mostró: el nombre nunca se usa como ruta.
  const d = (await descargasNuevas(pedido.desde)).find((x) => x.nombre === pedido.nombre);
  if (!d) throw new Error("Ese archivo ya no está en Descargas.");
  const origen = path.join(await dirDescargas(), d.nombre);
  if ((await fs.stat(origen)).size > MAX_BYTES) throw new Error("El archivo pasa de 2 GB.");
  const guardada = await leerGuardado(v.id);
  const id = `firefly-${(await sha256Archivo(origen)).slice(0, 12)}`;
  const ruta = `assets/${id}${path.extname(d.nombre).toLowerCase()}`;
  await fs.copyFile(origen, path.join(v.dir, ruta));
  const asset = await describirAsset(v.dir, ruta, { id, tipo: d.tipo, source: "archivo", licencia: LICENCIA, regenerar: { motor: "firefly", nombreOriginal: d.nombre } });
  let final = v.p;
  const conAsset = d.tipo === "audio" ? asset : (await conFocos({ dir: v.dir, log }, registrarAsset(v.p, asset), { ids: [id] })).p.assets[id] ?? asset;
  const version = await guardarEncima(v.id, `Escena ${es.indice + 1}: ${d.tipo === "audio" ? "sonido" : d.tipo} de Firefly`, (base) => {
    const ahora = escenasEnLinea(base).find((x) => x.escena.id === pedido.escena);
    if (!ahora) throw new Error("Esa escena ya no está en el video.");
    if (d.tipo === "audio") final = aplicarEdicion(registrarAsset(base, asset), { tipo: "agregarClipLibre", pista: PISTA_EFECTOS, asset: id, inicio: ahora.inicio, desde: 0, volumen: VOLUMEN_EFECTO });
    else {
      const puesta = reemplazarVisual(base, pedido.escena, conAsset);
      final = d.tipo === "imagen" ? conVida(puesta, pedido.escena, ahora.indice) : puesta;
    }
    return final;
  }, { guardada, copia: v.p });
  await registrarAssetsEnDb(v.id, final);
  return version;
}
