/**
 * UX-41: cómo decir en la lista de Trabajos que un trabajo ya se intentó antes. Sin nada del servidor:
 * lo usa la pantalla con lo que entrega /api/trabajos (`anteriores`, que guarda `relanzar` de cola.ts).
 */
import { segundos } from "./formato";

/** Lo que se guarda de cada intento que terminó mal (la misma forma que IntentoAnterior de cola.ts). */
export interface IntentoPrevio {
  estado: string;
  error: string | null;
  iniciado: string | null;
  terminado: string | null;
}

const QUE_PASO: Record<string, string> = { fallido: "falló", interrumpido: "se cortó", cancelado: "se canceló" };

/** Los datos de la frase de intentos, para decirla en cualquier idioma. null si es el primer intento. */
export interface DatosIntentos {
  /** Qué número de intento es éste (2 = el segundo). */
  intento: number;
  /** Estado del último intento que terminó mal (fallido, interrumpido, cancelado u otro). */
  estado: string;
  /** Cuánto duró el último intento, en segundos, si se sabe. */
  segundos: number | null;
  /** El último intento no llegó a empezar. */
  antes: boolean;
}

export function datosIntentos(anteriores: readonly IntentoPrevio[] | null | undefined): DatosIntentos | null {
  if (!anteriores?.length) return null;
  const ultimo = anteriores[anteriores.length - 1]!;
  const ini = ultimo.iniciado ? Date.parse(ultimo.iniciado) : NaN;
  const fin = ultimo.terminado ? Date.parse(ultimo.terminado) : NaN;
  const medido = Number.isFinite(ini) && Number.isFinite(fin);
  return { intento: anteriores.length + 1, estado: ultimo.estado, segundos: medido ? Math.max(0, (fin - ini) / 1000) : null, antes: !medido && !ultimo.iniciado };
}

/**
 * «2.º intento (el 1.º falló a los 6 min 36 s)»; con más de uno, se nombra el último. null si es el
 * primer intento.
 */
export function textoIntentos(anteriores: readonly IntentoPrevio[] | null | undefined): string | null {
  const d = datosIntentos(anteriores);
  if (!d) return null;
  const paso = QUE_PASO[d.estado] ?? "no terminó";
  const cuando = d.segundos !== null ? ` a los ${segundos(d.segundos)}` : d.antes ? " antes de empezar" : "";
  return `${d.intento}.º intento (el ${d.intento - 1}.º ${paso}${cuando})`;
}
