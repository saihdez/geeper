/**
 * Lo que se pidió al crear el video y que el importador aplica al armar geeper.json: la frase del final
 * de una fila de la tabla (tabla-videos.ts) y la voz elegida en «Nuevo» (una voz de estudio o de la
 * biblioteca, que después dice el guion completo). Vive en <proyecto>/pedido.json.
 */
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { dirProyecto } from "./rutas";
import { MAX_CTA } from "./tabla-videos";

/** Una voz que usa la tarjeta (las de Kokoro son las del estilo y no hace falta pedirlas). */
export const VozPedida = z.object({ motor: z.enum(["voxcpm", "wan2gp"]), voz: z.string().min(1).max(120) });
export type VozPedida = z.infer<typeof VozPedida>;
const Pedido = z.object({ cta: z.string().trim().min(1).max(MAX_CTA).optional(), voz: VozPedida.optional() });
export type PedidoVideo = z.infer<typeof Pedido>;

export async function guardarPedido(slug: string, p: PedidoVideo): Promise<void> {
  await fs.mkdir(dirProyecto(slug), { recursive: true });
  await fs.writeFile(path.join(dirProyecto(slug), "pedido.json"), JSON.stringify(Pedido.parse(p), null, 2));
}

/** El pedido de la carpeta del proyecto; si no hay o está roto, vacío. */
export async function leerPedido(dir: string): Promise<PedidoVideo> {
  try {
    return Pedido.parse(JSON.parse(await fs.readFile(path.join(dir, "pedido.json"), "utf8")));
  } catch {
    return {};
  }
}
