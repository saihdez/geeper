/**
 * Textos de datos (nombres y descripciones de listas) dichos en el idioma de la interfaz desde una ruta de API:
 * la frase entera si es conocida y, si no, cada pedazo («Mujer · inglés británico», «Hombre, grave»,
 * «Portada (centrada)»).
 */
import { enIdioma } from "./http";

export async function enIdiomaDatos(texto: string): Promise<string> {
  if (!texto) return texto;
  const entera = await enIdioma(texto);
  if (entera !== texto) return entera;
  const parentesis = /^(.+?) \(([^()]+)\)$/.exec(texto);
  if (parentesis) return `${await enIdiomaDatos(parentesis[1]!)} (${await enIdiomaDatos(parentesis[2]!)})`;
  const partes = await Promise.all(texto.split(" · ").map(async (a) => {
    const r = await enIdioma(a);
    if (r !== a) return r;
    return (await Promise.all(a.split(", ").map((b) => enIdioma(b)))).join(", ");
  }));
  return partes.join(" · ");
}
