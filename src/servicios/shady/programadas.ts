/**
 * Tareas programadas de ShadyAI: pedirle algo para que lo haga solo (una vez, cada día, ciertos días o cada
 * N horas). Aquí lo que no toca nada: el formato y el cálculo de la próxima vez, sin librerías de cron.
 * Las horas son las de esta computadora.
 */
import { z } from "zod";

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
export const MS_HORA = 3_600_000;
/** Cuánto se tolera entre la hora y el momento en que corre antes de llamarla «atrasada». */
export const GRACIA_MS = 5 * 60_000;
/** Cuántos resultados se guardan por tarea. */
export const MAX_HISTORIAL = 20;

export const Cuando = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("una"), en: z.string().refine((s) => Number.isFinite(Date.parse(s)), "Fecha no válida.") }),
  z.object({ tipo: z.literal("diaria"), hora: z.string().regex(HORA) }),
  z.object({ tipo: z.literal("semanal"), dias: z.array(z.number().int().min(0).max(6)).min(1).max(7), hora: z.string().regex(HORA) }),
  z.object({ tipo: z.literal("cada"), horas: z.number().int().min(1).max(24 * 14) }),
]);
export type Cuando = z.infer<typeof Cuando>;

/** El pedido para crear o editar una tarea programada. */
export const PedidoProgramada = z.object({
  titulo: z.string().trim().min(1).max(80),
  pedido: z.string().trim().min(3).max(8000),
  modelo: z.string().regex(/^[\w.:@/-]{1,200}$/).default("auto"),
  cuando: Cuando,
  activa: z.boolean().default(true),
});
export type PedidoProgramada = z.infer<typeof PedidoProgramada>;

export interface Resultado {
  huella?: string;
  id: string;
  inicio: string;
  fin: string;
  estado: "ok" | "error";
  texto: string;
  /** La conversación del historial de ShadyAI donde quedó. */
  charla?: string;
  /** Corrió tarde porque el servicio estaba apagado a su hora. */
  atrasada: boolean;
  /** La persona pulsó «Probar ahora». */
  manual: boolean;
  visto: boolean;
  segundos: number;
}

export interface Programada extends PedidoProgramada {
  id: string;
  creada: string;
  /** Desde cuándo cuenta «cada N horas» si todavía no corrió: se crea, se reanuda o se cambia el horario. */
  ancla: string;
  /** Cuándo toca la próxima vez (ISO); null si está pausada o ya corrió la de una sola vez. */
  proxima: string | null;
  /** La última vez que corrió por su horario (no cuenta «Probar ahora»); de aquí cuenta «cada N horas». */
  ultimaCorrida?: string;
  historial: Resultado[];
}

const aMinutos = (hora: string): [number, number] => [Number(hora.slice(0, 2)), Number(hora.slice(3, 5))];

/** El mismo día que `base`, a esa hora y minuto (en la hora de esta computadora). */
function ese(base: Date, dias: number, hora: string): Date {
  const [h, m] = aMinutos(hora);
  const d = new Date(base);
  d.setDate(d.getDate() + dias);
  d.setHours(h, m, 0, 0);
  return d;
}

/**
 * La próxima vez que toca, estrictamente después de `desde`. «una»: su fecha, si aún no pasó. «cada N horas»:
 * N horas después de `ancla` (la última corrida o, si no hubo, cuando se creó o reanudó).
 */
export function proximaVez(cuando: Cuando, desde: Date, ancla: Date = desde): Date | null {
  switch (cuando.tipo) {
    case "una": {
      const d = new Date(cuando.en);
      return d.getTime() > desde.getTime() ? d : null;
    }
    case "diaria": {
      for (let i = 0; i <= 1; i++) {
        const d = ese(desde, i, cuando.hora);
        if (d.getTime() > desde.getTime()) return d;
      }
      return null;
    }
    case "semanal": {
      for (let i = 0; i <= 7; i++) {
        const d = ese(desde, i, cuando.hora);
        if (d.getTime() > desde.getTime() && cuando.dias.includes(d.getDay())) return d;
      }
      return null;
    }
    case "cada": {
      let d = ancla.getTime() + cuando.horas * MS_HORA;
      // Si estuvo apagado mucho tiempo, no se acumulan vueltas: la siguiente es la primera después de ahora.
      if (d <= desde.getTime()) d = desde.getTime() + cuando.horas * MS_HORA;
      return new Date(d);
    }
  }
}

/** ¿Toca correr ahora? y, si sí, ¿es una atrasada (el servicio estaba apagado a su hora)? */
export function vencida(p: Pick<Programada, "activa" | "proxima">, ahora: Date): { toca: boolean; atrasada: boolean } {
  if (!p.activa || !p.proxima) return { toca: false, atrasada: false };
  const t = Date.parse(p.proxima);
  if (!Number.isFinite(t) || t > ahora.getTime()) return { toca: false, atrasada: false };
  return { toca: true, atrasada: ahora.getTime() - t > GRACIA_MS };
}
