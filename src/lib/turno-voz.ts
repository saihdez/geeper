/**
 * Cuándo alguien empieza a hablar, cuándo terminó y cuándo interrumpe, a partir del volumen del micrófono (RMS 0–1).
 * Las reglas son las de Pipecat (pipecat-ai, BSD-2-Clause; sin su código): confirmar la voz antes de contarla, no cerrar
 * el turno en una frase a medias y callarse si la persona habla encima. Puro: sin micrófono ni navegador.
 */

/** Tiempo hablando para contar como voz: un golpe en la mesa o una tecla duran menos. */
const CONFIRMAR_MS = 200;
/** Pausa entre sílabas que no corta la cuenta de arriba. */
const HUECO_MS = 250;
/** El ruido del lugar es lo más bajo que se oyó en esta ventana: al hablar siempre hay huecos. */
const VENTANA_RUIDO_MS = 3000;
const UMBRAL_MIN = 0.01;
const UMBRAL_MAX = 0.05;
const SOBRE_RUIDO = 2.5;

export function crearTurno({ silencioMs }: { silencioMs: number }) {
  let niveles: { t: number; nivel: number }[] = [];
  let anterior: number | null = null;
  let acumulado = 0;
  let ultimaVoz = -Infinity;
  let hablo = false;
  return {
    /** Una medida del volumen en el momento `t` (ms). `termino`: habló y lleva callado lo suficiente. */
    medir(nivel: number, t: number): { hablo: boolean; termino: boolean } {
      niveles = niveles.filter((n) => t - n.t < VENTANA_RUIDO_MS && n.nivel < nivel);
      niveles.push({ t, nivel });
      const ruido = niveles[0]!.nivel;
      const umbral = Math.min(UMBRAL_MAX, Math.max(UMBRAL_MIN, ruido * SOBRE_RUIDO));
      const paso = anterior === null ? 0 : Math.min(t - anterior, HUECO_MS);
      anterior = t;
      if (nivel > umbral) {
        acumulado = t - ultimaVoz > HUECO_MS ? 0 : acumulado + paso;
        ultimaVoz = t;
        if (acumulado >= CONFIRMAR_MS) hablo = true;
      }
      return { hablo, termino: hablo && t - ultimaVoz > silencioMs };
    },
  };
}

/** Mientras Geeper habla, su propia voz puede entrar por el micrófono: primero se mide y sólo cuenta algo bastante más fuerte. */
const MEDIR_ECO_MS = 900;
const INTERRUMPIR_MS = 350;
const INTERRUMPIR_MIN = 0.04;
const SOBRE_ECO = 1.8;

export function crearInterrupcion() {
  let inicio: number | null = null;
  let eco = 0;
  let desde: number | null = null;
  let ultimaVoz = 0;
  return {
    /** true cuando la persona habló encima el tiempo suficiente. */
    medir(nivel: number, t: number): boolean {
      inicio ??= t;
      if (t - inicio < MEDIR_ECO_MS) {
        eco = Math.max(eco, nivel);
        return false;
      }
      if (nivel > Math.max(INTERRUMPIR_MIN, eco * SOBRE_ECO)) {
        if (desde === null || t - ultimaVoz > HUECO_MS) desde = t;
        ultimaVoz = t;
        return t - desde >= INTERRUMPIR_MS;
      }
      return false;
    },
  };
}

/** Palabras con las que nadie termina una frase, en español y en inglés. */
const SIGUE = new Set(("y e o u ni pero porque aunque que si como cuando donde mientras con sin de del al para por en entre desde hasta hacia sobre según sea sean el la los las un una unos unas mi tu su mis tus sus "
  + "and or but because although that if when where while with without of to for in on from by the a an my your his her their").split(" "));
const MULETILLA = /^(eh+|em+|este|mmm*|um+|uh+)$/;

/** «Quiero que el título sea…», «ponlo en azul y»: la persona está pensando, no terminó. */
export function fraseIncompleta(texto: string): boolean {
  const t = texto.trim();
  if (!t || /[?!]$/.test(t)) return false;
  if (/(,|:|…|\.\.\.|-)$/.test(t)) return true;
  const ultima = t.toLowerCase().replace(/[^\p{L}\s]+$/u, "").split(/\s+/).at(-1) ?? "";
  return SIGUE.has(ultima) || MULETILLA.test(ultima);
}
