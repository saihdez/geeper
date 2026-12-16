/** «Nuevo video → Desde una carpeta»: lo que se pide y dónde queda cada video. */
import path from "node:path";
import { z } from "zod";
import { dirDatos } from "./rutas";

export const FORMAS = { vertical: "vertical", horizontal: "landscape", cuadrado: "square" } as const;
export const DURACIONES = [15, 20, 30] as const;

export const PedidoBrag = z.object({
  carpeta: z.string().trim().min(1, "Elige una carpeta").max(1000),
  pedido: z.string().trim().max(2000, "El pedido es muy largo").default(""),
  forma: z.enum(["vertical", "horizontal", "cuadrado"]).default("vertical"),
  segundos: z.union([z.literal(15), z.literal(20), z.literal(30)]).default(20),
});
export type PedidoBrag = z.infer<typeof PedidoBrag>;

/** Con «_» delante: ningún proyecto puede llamarse así. */
export const dirBrags = () => path.join(dirDatos(), "_brag");

export function dirBrag(id: string): string {
  if (!/^[a-z0-9]{6,40}$/i.test(id)) throw new Error("Video no válido");
  return path.join(dirBrags(), id);
}
