/** Guarda «Qué funciona» de cada negocio en `<datos>/referentes/<idNegocio>.json` (no toca la base). Sólo servidor. */
import fs from "node:fs";
import path from "node:path";
import { escribirAtomico } from "./archivos";
import { Referentes, sinReferentes } from "./referentes";
import { dirDatos } from "./rutas";

function archivoDe(idNegocio: string): string {
  if (!/^[A-Za-z0-9_-]{1,60}$/.test(idNegocio)) throw new Error("Ese negocio no existe.");
  return path.join(dirDatos(), "referentes", `${idNegocio}.json`);
}

/** Sin archivo, vacío. Uno que no se entiende lanza: no se pisa lo que la persona eligió. */
export function leerReferentes(idNegocio: string): Referentes {
  let texto: string;
  try {
    texto = fs.readFileSync(archivoDe(idNegocio), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return sinReferentes();
    throw e;
  }
  try {
    return Referentes.parse(JSON.parse(texto));
  } catch {
    throw new Error("No pude leer las cuentas que sigue este negocio. No las toqué: siguen en la carpeta de datos de Geeper.");
  }
}

let cola: Promise<unknown> = Promise.resolve();

/** Un cambio a la vez, siempre sobre lo último guardado (la lectura tarda y la persona puede quitar una cuenta). */
export function cambiarReferentes(idNegocio: string, f: (r: Referentes) => Referentes): Promise<Referentes> {
  const turno = cola.then(async () => {
    const nuevo = Referentes.parse(f(leerReferentes(idNegocio)));
    fs.mkdirSync(path.dirname(archivoDe(idNegocio)), { recursive: true });
    await escribirAtomico(archivoDe(idNegocio), JSON.stringify(nuevo));
    return nuevo;
  });
  cola = turno.catch(() => undefined);
  return turno;
}
