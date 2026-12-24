/**
 * De qué negocio es cada cosa que se crea (webs, avatares, imágenes, tableros…). Va en `pertenencias.jsonl`, en
 * la carpeta de datos: una línea por anotación y manda la última. Sólo se agrega al final, así la app y el worker
 * pueden anotar a la vez. Los videos guardan el suyo en la base (`Proyecto.negocioId`). Sólo servidor.
 *
 * Las claves son las de la Biblioteca («webs:<id>», «medio:<token>»…) y «trabajo:<id>» para lo que sale de la cola:
 * cuenta el negocio en uso al pedirlo, no el que esté cuando termine.
 */
import fs from "node:fs";
import path from "node:path";
import { negocioActivo } from "./negocios";
import { leerNegocios } from "./perfil-disco";
import { dirDatos } from "./rutas";

const archivo = () => path.join(dirDatos(), "pertenencias.jsonl");

/** Anota de quién es; sin `negocioId`, del que está en uso; con null, de nadie. Que falle no impide crear. */
export function anotarNegocio(clave: string, negocioId: string | null | undefined = negocioActivo(leerNegocios())?.id): void {
  if (negocioId === undefined) return;
  try {
    fs.appendFileSync(archivo(), `${JSON.stringify([clave, negocioId])}\n`);
  } catch (e) {
    console.error("No se pudo anotar de qué negocio es", clave, e);
  }
}

/** Clave → negocio (null: la persona dijo que de ninguno). */
export function leerPertenencias(): Map<string, string | null> {
  const mapa = new Map<string, string | null>();
  let texto: string;
  try {
    texto = fs.readFileSync(archivo(), "utf8");
  } catch {
    return mapa;
  }
  for (const linea of texto.split("\n")) {
    try {
      const [clave, id] = JSON.parse(linea) as [unknown, unknown];
      if (typeof clave === "string" && (id === null || typeof id === "string")) mapa.set(clave, id);
    } catch {
      // Una línea a medias (o la última, vacía) no quita las demás.
    }
  }
  return mapa;
}

/**
 * La lista con el negocio de cada cosa, para que la página muestre lo del que está en uso. `deducir`: para lo que
 * se hizo antes de anotarlo.
 */
export function conNegocio<T>(lista: T[], clave: (x: T) => string, deducir?: (x: T) => string | null | undefined): (T & { negocioId: string | null })[] {
  const de = leerPertenencias();
  return lista.map((x) => {
    const anotado = de.get(clave(x));
    return { ...x, negocioId: anotado !== undefined ? anotado : (deducir?.(x) ?? null) };
  });
}
