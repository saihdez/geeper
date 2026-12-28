/**
 * «Varias fotos»: el mismo arreglo a muchas fotos, o una foto en todas las medidas. Todo con el procesador
 * (BiRefNet y py/fotos_lote.py), así que no espera a la tarjeta. Las originales no se tocan.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { existsSync } from "node:fs";
import { zipSync } from "fflate";
import { PYTHON_CARAS } from "@/lib/caras";
import { encolar } from "@/lib/cola";
import { db } from "@/lib/db";
import { PedidoLote } from "@/lib/fotos-lote";
import type { Contexto } from "@/lib/pasos";
import { correr } from "@/lib/proceso";
import { quitarFondo } from "@/lib/quitar-fondo";
import { RAIZ_REPO } from "@/lib/rutas";
import { dirMotor, guardarMedio, leerMedio, nuevoToken, rutaArchivo } from "./artcraft-motor/medios";
import { TIPO_LOTE } from "./artcraft-motor/trabajos";

export async function pedirLote(p: PedidoLote): Promise<string> {
  if (!existsSync(PYTHON_CARAS)) throw new Error("Falta preparar el estudio de esta PC: abre «Sistema» y sigue los pasos.");
  for (const t of p.fotos) {
    const m = await leerMedio(t);
    if (m?.clase !== "image" || m.quitado) throw new Error("Una de las fotos ya no está: elige otra.");
  }
  return (await encolar(null, TIPO_LOTE, { lote: p })).id;
}

/** Una foto que falla no para a las demás: se dice cuántas faltaron. */
export async function arreglarFotos(ctx: Contexto & { signal?: AbortSignal; etapa: (texto: string, avance: number) => Promise<void> }, trabajo: string, payload: unknown, quitar: typeof quitarFondo = quitarFondo): Promise<{ medios: string[]; fallaron: number }> {
  const p = PedidoLote.parse((payload as { lote?: unknown } | null)?.lote);
  const dir = path.join(dirMotor(), "corridas", `lote-${trabajo}`);
  await fs.mkdir(dir, { recursive: true });
  const lote = nuevoToken("lote");
  const medios: string[] = [];
  let ultimo: unknown;
  let fallaron = 0;
  try {
    for (const [i, token] of p.fotos.entries()) {
      ctx.signal?.throwIfAborted();
      await ctx.etapa(p.fotos.length > 1 ? `Foto ${i + 1} de ${p.fotos.length}` : "Preparando tu foto", i / p.fotos.length);
      try {
        const m = await leerMedio(token);
        if (m?.clase !== "image") throw new Error("Ya no está la foto.");
        const foto = rutaArchivo(m);
        // El recorte también dice dónde está lo importante, para no cortarlo al cambiar de forma.
        const recorte = p.fondo !== "dejar" || p.formas.length ? path.join(dir, `${i}-recorte.png`) : undefined;
        if (recorte) await quitar(foto, recorte, { log: ctx.log, signal: ctx.signal });
        const ext = p.fondo === "quitar" ? "png" : "jpg";
        const salidas = (p.formas.length ? p.formas : [undefined]).map((forma, n) => ({ forma, ruta: path.join(dir, `${i}-${n}.${ext}`) }));
        const pedido = path.join(dir, `${i}.json`);
        await fs.writeFile(pedido, JSON.stringify({ foto, recorte, color: p.color, fondo: p.fondo, salidas }));
        const r = await correr(PYTHON_CARAS, ["-I", path.join(RAIZ_REPO, "py", "fotos_lote.py"), pedido], { signal: ctx.signal, permitirFallo: true });
        if (r.codigo !== 0) throw new Error(r.stderr.trim().split("\n").at(-1) || "No pude arreglar la foto.");
        for (const s of salidas) {
          const nombre = [(m.nombre ?? `Foto ${i + 1}`).replace(/\.[a-z0-9]{2,4}$/i, "").slice(0, 150), s.forma?.replace(":", "x")].filter(Boolean).join(" ");
          medios.push((await guardarMedio({ ruta: s.ruta }, { origen: "generado", lote, trabajo, nombre, motor: "Varias fotos" })).token);
        }
      } catch (e) {
        if (ctx.signal?.aborted) throw e;
        ultimo = e;
        fallaron++;
        ctx.log(`Foto ${i + 1}: ${(e as Error).message}`);
      }
    }
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
  if (!medios.length) throw ultimo;
  return { medios, fallaron };
}

/** Lo que salió de un pedido, en un .zip con nombres legibles. */
export async function zipLote(id: string): Promise<Buffer | null> {
  const t = await db.trabajo.findFirst({ where: { id, tipo: TIPO_LOTE, estado: "hecho" }, select: { resultado: true } });
  const tokens = (t?.resultado as { medios?: string[] } | null)?.medios ?? [];
  const archivos: Record<string, Uint8Array> = {};
  for (const [i, token] of tokens.entries()) {
    const m = await leerMedio(token);
    if (m && !m.quitado) archivos[`${String(i + 1).padStart(2, "0")}-${(m.nombre ?? "foto").replace(/[^\p{L}\p{N} _-]+/gu, "").trim() || "foto"}.${m.tipo}`] = await fs.readFile(rutaArchivo(m));
  }
  return Object.keys(archivos).length ? Buffer.from(zipSync(archivos, { level: 0 })) : null;
}
