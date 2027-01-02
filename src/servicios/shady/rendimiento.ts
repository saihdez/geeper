/**
 * Cómo rinde cada modelo en ShadyAI, para que el Automático aprenda solo. Por cada respuesta se anota cuánto
 * tardó, si falló o se negó, y el voto de la persona (👍/👎); con eso el Automático reordena sus opciones de
 * cada tipo de pedido: sube al que responde bien y rápido, baja al que falla, se niega o recibe 👎.
 *
 * Al principio manda el orden de siempre (`rutaAutomatica`); los datos lo van moviendo a medida que se juntan.
 * Para aprender de los que casi no usa, de vez en cuando prueba primero uno gratis (Nemotron o la IA de esta
 * PC), nunca uno que gaste la suscripción. Todo es puro: el servicio guarda y lee el archivo.
 */

export interface Agregado {
  /** Respuestas que llegaron. */
  n: number;
  fallos: number;
  negativas: number;
  /** Votos de la persona. */
  pos: number;
  neg: number;
  /** Las últimas duraciones, en milisegundos. */
  ms: number[];
}

export interface Rendimiento {
  v: 1;
  /** Por modelo y por clave («simple:charla», «dificil:codigo», «repo»…); «*» junta todas. */
  modelos: Record<string, Record<string, Agregado>>;
  /** Las últimas respuestas, para poder votarlas después. */
  respuestas: { id: string; motor: string; clave: string; voto?: 1 | -1 }[];
  /** Pedidos por clave: cada tanto se prueba uno poco conocido. */
  turnos: Record<string, number>;
}

export type Resultado = "ok" | "fallo" | "negativa";

const MUESTRAS = 30;
const RESPUESTAS = 400;
/** Cada cuántos pedidos de una clave se prueba un gratis poco conocido. */
const CADA = 8;
/** Con menos respuestas que esto en una clave, todavía «no se conoce». */
const CONOCIDO = 3;

export const rendimientoVacio = (): Rendimiento => ({ v: 1, modelos: {}, respuestas: [], turnos: {} });

const nuevo = (): Agregado => ({ n: 0, fallos: 0, negativas: 0, pos: 0, neg: 0, ms: [] });

function agregado(r: Rendimiento, motor: string, clave: string): Agregado {
  const m = (r.modelos[motor] ??= {});
  return (m[clave] ??= nuevo());
}

/** Lo que haya guardado, o vacío si el archivo no sirve. */
export function leerRendimiento(crudo: string | null): Rendimiento {
  try {
    const v = JSON.parse(crudo ?? "null") as Partial<Rendimiento> | null;
    if (v?.v === 1 && v.modelos && Array.isArray(v.respuestas)) return { v: 1, modelos: v.modelos, respuestas: v.respuestas, turnos: v.turnos ?? {} };
  } catch { /* se empieza de cero */ }
  return rendimientoVacio();
}

/** Anota una respuesta (o un fallo) en su clave y en «*». */
export function registrar(r: Rendimiento, e: { motor: string; clave: string; resultado: Resultado; ms?: number; id?: string }): Rendimiento {
  for (const clave of [e.clave, "*"]) {
    const a = agregado(r, e.motor, clave);
    a.n++;
    if (e.resultado === "fallo") a.fallos++;
    if (e.resultado === "negativa") a.negativas++;
    if (e.resultado === "ok" && e.ms !== undefined && Number.isFinite(e.ms)) a.ms = [...a.ms, Math.round(e.ms)].slice(-MUESTRAS);
  }
  if (e.id && e.resultado === "ok") r.respuestas = [...r.respuestas, { id: e.id, motor: e.motor, clave: e.clave }].slice(-RESPUESTAS);
  return r;
}

/** Suma (o quita) un voto a un modelo en una clave y en «*». */
export function calificar(r: Rendimiento, motor: string, clave: string, voto: 1 | -1, signo: 1 | -1 = 1): Rendimiento {
  for (const k of [clave, "*"]) {
    const a = agregado(r, motor, k);
    if (voto === 1) a.pos = Math.max(0, a.pos + signo);
    else a.neg = Math.max(0, a.neg + signo);
  }
  return r;
}

/** El voto de la persona a una respuesta; cambiarlo o quitarlo (0) deshace el anterior. */
export function votar(r: Rendimiento, id: string, voto: 1 | -1 | 0): boolean {
  const resp = r.respuestas.find((x) => x.id === id);
  if (!resp) return false;
  if (resp.voto) calificar(r, resp.motor, resp.clave, resp.voto, -1);
  if (voto) calificar(r, resp.motor, resp.clave, voto);
  if (voto) resp.voto = voto;
  else delete resp.voto;
  return true;
}

const mediana = (xs: number[]) => {
  if (!xs.length) return null;
  const o = [...xs].sort((a, b) => a - b), m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m]! : (o[m - 1]! + o[m]!) / 2;
};

/**
 * Qué tan bien responde (0 a 1), con lo que se sabe y lo que se suponía (`previo`). Cada respuesta buena suma;
 * un fallo o una negativa resta, y un 👎 pesa el doble. Con pocos datos manda `previo`.
 */
export function calidad(a: Agregado | undefined, previo: number): number {
  if (!a) return previo;
  const buenos = Math.max(0, a.n - a.fallos - a.negativas - a.neg) + a.pos;
  const malos = a.fallos + a.negativas + 2 * a.neg;
  const k = 4;
  return (buenos + k * previo) / (buenos + malos + k);
}

/** Cuánto pesa la velocidad según lo que se pide: en lo rápido mucho, en lo más difícil nada. */
const PESO_VELOCIDAD: Record<string, number> = { simple: 0.12, normal: 0.06, dificil: 0.02, maximo: 0 };

const gratis = (motor: string) => /^(nemotron|local$|basalt:|lms:|gguf:|magnitude:)/.test(motor);

/**
 * La ruta del Automático, reordenada por cómo rindió cada modelo en esta clave. `aprendido` dice si el primero
 * cambió por los datos y `probando` si se puso primero uno gratis poco conocido para aprender de él.
 */
export function ordenarPorRendimiento(ruta: readonly string[], r: Rendimiento, clave: string): { ruta: string[]; aprendido: boolean; probando: boolean } {
  if (ruta.length < 2) return { ruta: [...ruta], aprendido: false, probando: false };
  const nivel = clave.split(":")[0] ?? "normal";
  const tiempos = ruta.map((m) => mediana(r.modelos[m]?.[clave]?.ms ?? r.modelos[m]?.["*"]?.ms ?? []));
  const medidos = tiempos.filter((t): t is number => t !== null);
  const masRapido = medidos.length ? Math.min(...medidos) : null;
  const puntos = ruta.map((m, i) => {
    const previo = Math.max(0.3, 0.9 - 0.08 * i);
    const t = tiempos[i];
    const lento = t !== null && t !== undefined && masRapido ? Math.min(3, Math.log2(Math.max(1, t / masRapido))) : 0;
    return { m, i, p: calidad(r.modelos[m]?.[clave], previo) - (PESO_VELOCIDAD[nivel] ?? 0.05) * lento };
  });
  const orden = [...puntos].sort((a, b) => b.p - a.p || a.i - b.i).map((x) => x.m);
  const turno = (r.turnos[clave] = (r.turnos[clave] ?? 0) + 1);
  const desconocido = turno % CADA === 0 ? orden.slice(1).find((m) => gratis(m) && (r.modelos[m]?.[clave]?.n ?? 0) < CONOCIDO) : undefined;
  if (desconocido) return { ruta: [desconocido, ...orden.filter((m) => m !== desconocido)], aprendido: false, probando: true };
  return { ruta: orden, aprendido: orden[0] !== ruta[0], probando: false };
}

/** Lo que se muestra de cada modelo: cuántas respuestas, cuánto tarda, qué tan seguido responde y los votos. */
export interface ResumenModelo { n: number; segundos: number | null; fiable: number; aprobacion: number | null }

export function resumenRendimiento(r: Rendimiento): Record<string, ResumenModelo> {
  const fuera: Record<string, ResumenModelo> = {};
  for (const [motor, claves] of Object.entries(r.modelos)) {
    const a = claves["*"];
    if (!a || a.n === 0) continue;
    const t = mediana(a.ms);
    fuera[motor] = {
      n: a.n,
      segundos: t === null ? null : Math.round(t / 100) / 10,
      fiable: Math.round(((a.n - a.fallos - a.negativas) / a.n) * 100) / 100,
      aprobacion: a.pos + a.neg ? Math.round((a.pos / (a.pos + a.neg)) * 100) / 100 : null,
    };
  }
  return fuera;
}

/** La respuesta es una negativa («no puedo ayudarte con eso», «I can't help with that»…). */
export function esNegativa(texto: string): boolean {
  const inicio = texto.trim().slice(0, 280);
  return /^(lo siento|disculpa|perd[oó]n|i'?m sorry|sorry|i apologi[sz]e)?[,.!\s]*(pero\s+|but\s+)?(no puedo|no me es posible|no estoy en condiciones de|no voy a|i can'?t|i cannot|i won'?t|i'?m (not able|unable) to)\b.{0,120}\b(ayudar|ayudarte|hacer eso|cumplir|proporcionar|dar(te)? (esa|esta)|help|assist|provide|comply|do that)/i.test(inicio);
}
