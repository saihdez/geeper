/**
 * Los catálogos y avisos del servidor (Workflows, Media, Programas, Juegos…) dichos en el idioma de la interfaz:
 * las rutas de API los arman en español y aquí se dicen en el idioma de la cookie. Sin cookie (el worker, la web
 * estática) o en español, todo queda como viene.
 */
import { traducirError, traducirFrase } from "./frases-servidor";

export interface ContextoIdioma {
  idioma: string;
  /** Una frase conocida («servidor.frases») en el idioma; una desconocida, tal cual. */
  frase: (texto: string) => string;
  /** Como `frase`, pero reparte un error que junta varias frases con «; ». */
  error: (texto: string) => string;
  /** El texto de un id de un catálogo en los mensajes (`ruta.clave`), o null si no hay (se usa el del dato). */
  mensaje: (ruta: string, clave: string) => string | null;
}

const IGUAL: ContextoIdioma = { idioma: "es", frase: (t) => t, error: (t) => t, mensaje: () => null };

/** El contexto de idioma de la petición en curso. */
export async function contextoIdioma(): Promise<ContextoIdioma> {
  try {
    const { getLocale, getTranslations } = await import("next-intl/server");
    const idioma = await getLocale();
    if (idioma === "es") return IGUAL;
    const t = await getTranslations();
    const decir = (clave: string, valores?: Record<string, string>) => (t as unknown as (c: string, v?: Record<string, string>) => string)(`servidor.frases.${clave}`, valores);
    const tiene = (t as unknown as { has: (c: string) => boolean }).has;
    return {
      idioma,
      frase: (texto) => (texto ? traducirFrase(texto, decir) : texto),
      error: (texto) => (texto ? traducirError(texto, decir) : texto),
      mensaje: (ruta, clave) => {
        const completa = `${ruta}.${clave}`;
        return tiene.call(t, completa) ? (t as unknown as (c: string) => string)(completa) : null;
      },
    };
  } catch {
    return IGUAL;
  }
}
