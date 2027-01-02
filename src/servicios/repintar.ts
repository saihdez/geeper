/**
 * Volver a dibujar las imágenes de un video nuevo con el modelo de imagen elegido en «Nuevo»
 * (modelos-imagen.ts), antes de animarlas. MoneyPrinterTurbo ya dibujó cada escena con Z-Image Turbo y
 * dejó la descripción que usó (`regenerar.prompt`): con ella, el otro modelo dibuja la misma escena. Todas
 * van en una sola carga del modelo. Si una imagen no sale, esa escena se queda con la de MPT; si no sale
 * ninguna, el video sigue igual que antes: nunca queda peor.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { randomInt } from "node:crypto";
import { describirAsset, guardarProyecto, registrarAssetsEnDb } from "@/lib/almacen";
import { sha256Archivo } from "@/lib/archivos";
import { reemplazarVisual } from "@/lib/ediciones";
import type { Proyecto } from "@/lib/esquema";
import { escenasEnLinea } from "@/lib/linea";
import { ajustesEdicion, LICENCIA_RETOQUE, MODELO_RETOQUE } from "@/lib/avatares";
import { promptConElementos, type GrupoElemento } from "@/lib/elementos";
import { ajustesImagen, modeloImagen } from "@/lib/modelos-imagen";
import { RESOLUCION_CUADRO } from "./actuar";
import { rutasCopiadas } from "./elementos";
import type { ContextoPlano } from "./plano";
import { correr } from "@/lib/proceso";
import { versionDeProyecto } from "@/lib/render";
import { dibujarNube } from "./nvidia-visual";
import { FFMPEG } from "@/lib/rutas";
import { generarImagenesLote, instalacionWan2gp, Wan2gpColgado } from "@/lib/wan2gp";

/** Las escenas con la imagen de MPT y lo que se le pide al modelo para cada una (función pura). */
export function pedidosRepintar(p: Proyecto): { escena: string; numero: number; asset: string; prompt: string }[] {
  return escenasEnLinea(p).flatMap((e) => {
    const a = p.assets[e.visual.asset];
    if (a?.source !== "mpt") return [];
    const prompt = typeof a.regenerar.prompt === "string" && a.regenerar.prompt.trim() ? a.regenerar.prompt.trim() : e.escena.texto.trim();
    return prompt ? [{ escena: e.escena.id, numero: e.indice + 1, asset: a.id, prompt }] : [];
  });
}

/** Dibuja de nuevo las escenas de MPT con `modelo` (usa la GPU). Devuelve los números de escena rehechos. */
export async function repintarEscenas(ctx: ContextoPlano, proyectoId: string, modelo: string | null, elementos: GrupoElemento[] = []): Promise<number[]> {
  // Con elementos dibuja Qwen Edit, que es el que copia lo que hay en las fotos.
  const m = elementos.length || !modelo ? { nombre: "tus elementos", licencia: LICENCIA_RETOQUE, modelType: MODELO_RETOQUE, nube: undefined } : modeloImagen(modelo);
  const { p } = await versionDeProyecto(proyectoId);
  const pedidos = pedidosRepintar(p);
  if (!pedidos.length) return [];
  const semilla = randomInt(1_000_000_000);
  const fotos = rutasCopiadas(path.join(ctx.dir, "build", "elementos"), elementos);
  const ajustes = pedidos.map((x, i) => elementos.length || !modelo
    ? { ...ajustesEdicion(promptConElementos(x.prompt, elementos), fotos, semilla + i), resolution: RESOLUCION_CUADRO[p.formato] }
    : ajustesImagen(modelo, x.prompt, p.formato, semilla + i));
  const corrida = path.join(ctx.dir, "build", "repintar", new Date().toISOString().replace(/[:.]/g, "-"));
  ctx.log(`Imágenes con ${m.nombre}: ${pedidos.length} escenas en una sola carga del modelo.`);
  let rutas: (string | null)[];
  if (m.nube) {
    // Por internet, una por una: si una falla, esa escena se queda con la de MPT.
    await fs.mkdir(corrida, { recursive: true });
    rutas = [];
    for (const [i, a] of ajustes.entries()) {
      try {
        rutas.push(await dibujarNube(m.nube, String(a.prompt), p.formato, path.join(corrida, `nube-${i + 1}.jpg`), ctx.signal));
      } catch (e) {
        if (ctx.signal?.aborted) throw e;
        ctx.log(`Escena ${pedidos[i]!.numero}: ${e instanceof Error ? e.message.split("\n")[0] : e}`);
        rutas.push(null);
      }
      ctx.alAvanzar?.({ fase: "generando", avance: (i + 1) / ajustes.length, paso: i + 1, pasos: ajustes.length });
    }
  } else try {
    rutas = await generarImagenesLote({ instalacion: instalacionWan2gp(), ajustes, dirCorrida: corrida, signal: ctx.signal, log: ctx.log, alAvanzar: ctx.alAvanzar });
  } catch (e) {
    if (ctx.signal?.aborted || e instanceof Wan2gpColgado) throw e;
    ctx.log(`No salieron las imágenes con ${m.nombre} (${e instanceof Error ? e.message.split("\n")[0] : e}); el video sigue con las de MoneyPrinterTurbo.`);
    return [];
  }
  let nuevo = (await versionDeProyecto(proyectoId)).p;
  const hechas: number[] = [];
  for (const [i, x] of pedidos.entries()) {
    const ruta = rutas[i];
    if (!ruta) {
      ctx.log(`Escena ${x.numero}: no salió la imagen; se queda con la de MoneyPrinterTurbo.`);
      continue;
    }
    // La persona pudo cambiar la escena mientras se dibujaba: sólo se pisa la imagen de MPT.
    const es = escenasEnLinea(nuevo).find((e) => e.escena.id === x.escena);
    if (!es || es.visual.asset !== x.asset) continue;
    const png = path.join(corrida, `escena-${x.numero}.png`);
    if (path.extname(ruta).toLowerCase() === ".png") await fs.copyFile(ruta, png);
    else await correr(FFMPEG, ["-v", "error", "-y", "-i", ruta, png]);
    const id = `img-${(await sha256Archivo(png)).slice(0, 12)}`;
    const destino = `assets/${id}.png`;
    await fs.copyFile(png, path.join(ctx.dir, destino));
    const asset = await describirAsset(ctx.dir, destino, {
      id,
      tipo: "imagen",
      source: "wan",
      licencia: m.licencia,
      regenerar: { motor: m.nube ? "nvidia" : "wan2gp", modelo: m.modelType, prompt: x.prompt, ajustes: ajustes[i]!, repintada: true, de: x.asset },
    });
    nuevo = reemplazarVisual(nuevo, x.escena, asset);
    hechas.push(x.numero);
  }
  if (!hechas.length) return [];
  await guardarProyecto(proyectoId, nuevo, `Imágenes nuevas con ${m.nombre} (escenas ${hechas.join(", ")})`);
  await registrarAssetsEnDb(proyectoId, nuevo);
  return hechas;
}
