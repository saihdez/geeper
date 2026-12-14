/**
 * Lo que hace el worker con un pedido de ArtCraft: correr el modelo local con Wan2GP (toma su turno de la
 * tarjeta como todo lo demás) y guardar lo que salió como archivos del motor, que es de donde ArtCraft los
 * lee. Del registro de la corrida quedan los ajustes y la salida de Wan2GP; las imágenes y el video no se
 * guardan dos veces.
 */
import { randomInt } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import type { Contexto } from "../pasos";
import { generarImagenes, generarPlano, instalacionWan2gp, type Avance } from "../wan2gp";
import { ajustesDelPlan, motorDelPlan, Plan } from "./catalogo";
import { dirMotor, guardarMedio, leerMedio, nuevoToken, rutaArchivo } from "./medios";

export interface ContextoArtcraft extends Contexto {
  signal?: AbortSignal;
  alAvanzar?: (a: Avance) => void;
}

/** Para las pruebas: generar sin Wan2GP. */
export interface Motores {
  imagenes: typeof generarImagenes;
  plano: typeof generarPlano;
}

async function rutaDe(token: string): Promise<string> {
  const m = await leerMedio(token);
  if (!m || m.clase !== "image") throw new Error("Ya no está una de las imágenes del pedido. Vuelve a pedirlo desde ArtCraft.");
  return rutaArchivo(m);
}

export async function generarParaArtcraft(ctx: ContextoArtcraft, trabajo: string, payload: unknown, motores: Motores = { imagenes: generarImagenes, plano: generarPlano }): Promise<{ medios: string[]; lote?: string }> {
  const plan = Plan.parse((payload as { plan?: unknown } | null)?.plan);
  const referencias = plan.clase === "image" ? await Promise.all(plan.referencias.map(rutaDe)) : [];
  const inicio = plan.clase === "video" && plan.inicio ? await rutaDe(plan.inicio) : undefined;
  const ajustes = ajustesDelPlan(plan, { referencias, inicio }, randomInt(2_147_483_647));
  const dirCorrida = path.join(dirMotor(), "corridas", `${new Date().toISOString().replace(/[:.]/g, "-")}-${trabajo}`);
  ctx.log(`ArtCraft: ${motorDelPlan(plan)} (${ajustes.model_type}, ${ajustes.resolution}). Prompt: ${plan.prompt}`);
  const op = { instalacion: instalacionWan2gp(), ajustes, dirCorrida, signal: ctx.signal, log: ctx.log, alAvanzar: ctx.alAvanzar };
  const salidas = plan.clase === "video" ? [await motores.plano(op)] : await motores.imagenes(op);
  if (!salidas.length) throw new Error("Wan2GP terminó sin dejar el archivo.");
  const lote = salidas.length > 1 ? nuevoToken("lote") : undefined;
  const medios: string[] = [];
  for (const salida of salidas) {
    const m = await guardarMedio({ ruta: salida }, { origen: "generado", lote, prompt: plan.prompt, modelo: plan.modelo, motor: motorDelPlan(plan), trabajo });
    medios.push(m.token);
    // Ya está guardado: se quita la copia de la corrida (sólo si de verdad quedó dentro de ella).
    if (path.resolve(salida).startsWith(path.resolve(dirCorrida) + path.sep)) await fs.rm(salida, { force: true });
  }
  ctx.log(`ArtCraft: ${medios.length === 1 ? "listo el archivo" : `listos ${medios.length} archivos`} (${medios.join(", ")})`);
  return { medios, lote };
}
