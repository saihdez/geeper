/** «Nuevo → Una escena de acción»: lo que se pide (lo usan el formulario, la API y el trabajo «accion.crear»). */
import { z } from "zod";
import { Formato } from "./esquema";

/** Segundos de cada toma: el tope del modelo de video. */
export const SEGUNDOS_TOMA = 5;
export const TOMAS_ACCION = [1, 2, 3] as const;

export const PedidoAccion = z.object({
  /** Lo que se tiene que ver pasar. */
  que: z.string().trim().min(8, "Cuenta un poco más qué tiene que pasar").max(600),
  formato: Formato,
  tomas: z.number().int().min(1).max(TOMAS_ACCION.length),
});
export type PedidoAccion = z.infer<typeof PedidoAccion>;
