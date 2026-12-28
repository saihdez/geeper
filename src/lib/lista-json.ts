/** Una lista chica guardada entera en un JSON (tableros, elementos). Los cambios van de a uno: dos a la vez no se pisan. */
import fs from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { escribirAtomico } from "./archivos";

/** `ruta` es una función porque la carpeta de datos se decide al usarla. */
export function listaJson<T>(ruta: () => string, clave: string, item: z.ZodType<T>) {
  const Archivo = z.object({ [clave]: z.array(item) });
  async function leer(): Promise<T[]> {
    let texto: string;
    try {
      texto = await fs.readFile(ruta(), "utf8");
    } catch {
      return [];
    }
    let datos: unknown;
    try {
      datos = JSON.parse(texto);
    } catch {
      datos = null;
    }
    const r = Archivo.safeParse(datos);
    if (r.success) return r.data[clave] as T[];
    // Un archivo roto no se pisa: se aparta para poder recuperarlo a mano.
    await fs.rename(ruta(), `${ruta()}.roto-${Date.now()}`).catch(() => {});
    return [];
  }
  let cola: Promise<unknown> = Promise.resolve();
  /** Si `cambio` lanza, no se guarda nada. */
  function cambiar<R>(cambio: (lista: T[]) => R): Promise<R> {
    const r = cola.then(async () => {
      const lista = await leer();
      const valor = cambio(lista);
      await fs.mkdir(path.dirname(ruta()), { recursive: true });
      await escribirAtomico(ruta(), JSON.stringify({ [clave]: lista }, null, 2));
      return valor;
    });
    cola = r.catch(() => {});
    return r;
  }
  return { leer, cambiar };
}
