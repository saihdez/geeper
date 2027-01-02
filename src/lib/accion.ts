/** «Nuevo → Una escena de acción»: lo que se pide y su plan (lo usan el formulario, el ensayo, la API y el trabajo «accion.crear»). */
import { z } from "zod";
import { CamaraToma, completarEnsayo, figuraDe, Maqueta, Recorrido, type TomaEnsayo } from "./ensayo";
import { Formato } from "./esquema";

import { CINE, maxTomas, secuencias, SEGUNDOS_TOMA } from "./cine";
export { SEGUNDOS_TOMA };
export const TOMAS_ACCION = [1, 2, 3] as const;

export const PlanAccion = z.object({
  /** Quién es, igual en todas las tomas (inglés, como lo demás). */
  sujeto: z.string().trim().min(5).max(2000),
  /** Dónde pasa y qué hay a cada lado, igual en todas las tomas. */
  lugar: z.string().trim().min(10).max(2000),
  /** Para el ensayo. Si la IA lo escribe mal no se pierde el plan: `conEnsayo` pone uno. */
  maqueta: Maqueta.optional().catch(undefined),
  /** En orden: la foto con la que empieza cada toma y lo que se mueve en ella. */
  tomas: z.array(z.object({
    segundos: z.number().int().min(1).max(SEGUNDOS_TOMA).optional(),
    cuadro: z.string().trim().min(15).max(2000), movimiento: z.string().trim().min(15).max(2000),
    recorrido: Recorrido.optional().catch(undefined), otros: z.array(Recorrido).max(2).optional().catch(undefined), camara: CamaraToma.optional().catch(undefined),
  })).min(1).max(maxTomas),
});
export type PlanAccion = z.infer<typeof PlanAccion>;
type Toma = Omit<PlanAccion["tomas"][number], keyof TomaEnsayo> & TomaEnsayo;
export type PlanEnsayado = Omit<PlanAccion, "maqueta" | "tomas"> & { maqueta: Maqueta; tomas: Toma[] };

/** El plan con su ensayo completo y ordenado. */
export function conEnsayo(plan: PlanAccion): PlanEnsayado {
  const { maqueta, tomas } = completarEnsayo(plan.maqueta && {
    ...plan.maqueta, figura: figuraDe(plan.sujeto, plan.maqueta.figura), otros: plan.maqueta.otros.map((o) => ({ ...o, figura: figuraDe(o.quien, o.figura) })),
  }, plan.tomas);
  return { ...plan, maqueta, tomas: plan.tomas.map((t, i) => ({ ...t, ...tomas[i]!, ...(t.segundos && t.camara ? { camara: t.camara } : {}) })) };
}

const Base = z.object({
  /** Lo que se tiene que ver pasar. */
  que: z.string().trim().min(8, "Cuenta un poco más qué tiene que pasar").max(600),
  formato: Formato,
  tomas: z.number().int().min(1).max(maxTomas),
});
/** Para el ensayo: la forma del video no cambia el plan. */
export const PedidoEnsayo = Base.omit({ formato: true }).extend({
  cine: z.enum(secuencias).optional(),
}).refine(p => p.cine ? CINE[p.cine].length === p.tomas : p.tomas <= TOMAS_ACCION.length);
export const PedidoAccion = Base.extend({
  /** El del ensayo que la persona vio: se filma ése, sin pensarlo otra vez. */
  plan: PlanAccion.optional(),
  /** Que el modelo de video copie el movimiento de cámara del ensayo (guia-camara.ts), no sólo su descripción. */
  seguirCamara: z.boolean().optional(),
}).refine((p) => p.plan ? p.plan.tomas.length === p.tomas : p.tomas <= TOMAS_ACCION.length, "El ensayo no es de esta duración. Haz otro o quítalo.");
export type PedidoAccion = z.infer<typeof PedidoAccion>;
