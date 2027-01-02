/**
 * Idiomas de la interfaz (docs/PLAN-INGLES.md). Sin rutas por idioma: la preferencia va en una cookie que lee
 * el servidor (src/i18n/request.ts). Este módulo sirve en los dos lados y no importa nada de Node.
 */
export const IDIOMAS = ["es", "en"] as const;
export type Idioma = (typeof IDIOMAS)[number];
export const IDIOMA_BASE: Idioma = "es";
export const COOKIE_IDIOMA = "geeper-idioma";

export function esIdioma(v: unknown): v is Idioma {
  return typeof v === "string" && (IDIOMAS as readonly string[]).includes(v);
}

type Arbol = { [clave: string]: string | readonly string[] | Arbol };
const esRama = (v: unknown): v is Arbol => typeof v === "object" && v !== null && !Array.isArray(v);

/** Los textos de un idioma sobre los de la base: una clave que falta se ve en español, nunca la clave. */
export function conBase(base: Arbol, idioma: Arbol): Arbol {
  const salida: Arbol = { ...base };
  for (const [k, v] of Object.entries(idioma)) {
    const b = base[k];
    // Una lista (las sugerencias del chat) se reemplaza entera: mezclarla dejaría frases de los dos idiomas.
    salida[k] = esRama(v) && esRama(b) ? conBase(b, v) : v;
  }
  return salida;
}

/** Guarda el idioma elegido (en el navegador; dura 5 años). Después hay que volver a pedir la página al servidor. */
export function guardarIdioma(idioma: Idioma) {
  document.cookie = `${COOKIE_IDIOMA}=${idioma}; path=/; max-age=${60 * 60 * 24 * 365 * 5}; samesite=lax`;
}
