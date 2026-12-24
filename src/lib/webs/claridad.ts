/**
 * Textos de una web que suenan a relleno o cuestan de leer: portada larga, botones que no se entienden solos
 * y frases que sirven para cualquier negocio. Sólo avisa. Puro.
 * Las reglas salen de Taste Skill (Leonxlnx, MIT) y de Hallmark (Together AI, MIT), llevadas al español.
 */
import type { Seccion } from "./esquema";

const FRASES = [
  /en el (?:mundo|entorno) actual/, /llev(?:a|amos|e) (?:tu|su) [\p{L} ]{2,30} al (?:siguiente|pr[oó]ximo) nivel/u, /al alcance de (?:tu|su) mano/,
  /soluciones (?:integrales|innovadoras|a (?:tu|su) medida)/, /(?:la )?mejor calidad/, /calidad y (?:servicio|confianza)/, /l[ií]deres en/,
  /experiencia [uú]nica/, /de primer nivel/, /de vanguardia/, /tu mejor opci[oó]n/, /no busques m[aá]s/, /marcamos la diferencia/,
  /(?:potencia|transforma|impulsa) tu/, /todo lo que necesitas en un solo lugar/, /comprometidos con/, /nuestra pasi[oó]n/,
  /next level/, /cutting[- ]edge/, /world[- ]class/, /one[- ]stop shop/, /look no further/, /at your fingertips/, /\b(?:seamless|unlock|elevate)\b/,
].map((r) => new RegExp(`(?<![\\p{L}])(?:${r.source})(?![\\p{L}])`, "iu"));

/** La primera frase hecha del texto, tal como está escrita; null si no hay. */
export function fraseHecha(texto: string): string | null {
  for (const r of FRASES) {
    const m = r.exec(texto);
    if (m) return m[0];
  }
  return null;
}

/** Lo que la gente lee como prueba: clientes, porcentajes, años o estrellas. Un precio no cuenta. */
const CIFRA = /(?:\+\s?\d+(?:[.,]\d+)*(?![\d.,]|\s*\d)|\d[\d.,]*\s?\+|m[aá]s de \d[\d.,]*|\d{2,3}\s?%)(?:\s+(?:de\s+)?\p{L}+)?|\d[\d.,]*\s+(?:clientes|familias|empresas|estrellas|customers|clients)(?!\p{L})/iu;

export type Claridad = { clave: "portadaLarga" } | { clave: "botonLargo"; frase: string } | { clave: "fraseHecha" | "cifra"; frase: string };

const MAX_TITULO = 80, MAX_BAJADA = 220, MAX_PALABRAS_BOTON = 4;

/** Como mucho un aviso por sección: el que más estorba. */
export function claridadDe({ tipo, datos: d }: Seccion): Claridad | null {
  if (tipo === "portada" && ((d.titulo?.length ?? 0) > MAX_TITULO || (d.texto?.length ?? 0) > MAX_BAJADA)) return { clave: "portadaLarga" };
  if (d.boton && d.boton.trim().split(/\s+/).length > MAX_PALABRAS_BOTON) return { clave: "botonLargo", frase: d.boton };
  const textos = [d.titulo, d.texto, ...(d.items ?? []).flatMap((i) => [i.titulo, i.texto])].filter(Boolean).join("\n");
  const cifra = tipo === "precios" ? null : CIFRA.exec(textos);
  if (cifra) return { clave: "cifra", frase: cifra[0] };
  const frase = fraseHecha(textos);
  return frase ? { clave: "fraseHecha", frase } : null;
}
