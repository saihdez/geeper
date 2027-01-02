import path from "node:path";
import { z } from "zod";
import { dirConfig } from "./redes/config";
import { escribirPrivado, leerPrivado, noExiste } from "./redes/archivo-privado";

const opciones = z.strictObject({
  analisis: z.boolean(), revisar: z.boolean(), reparar: z.boolean(),
  codigo: z.boolean(), memoria: z.boolean(), contexto: z.boolean(),
});
export type OpcionesHarness = z.infer<typeof opciones>;
const archivo = () => path.join(dirConfig(), "harness.json");

export function opcionesHarness(): OpcionesHarness {
  try {
    return opciones.parse(JSON.parse(leerPrivado(archivo()).toString("utf8")));
  } catch (e) {
    const valor = noExiste(e);
    return { analisis: valor, revisar: valor, reparar: valor, codigo: valor, memoria: valor, contexto: valor };
  }
}

export function configurarHarness(valor: unknown) {
  const config = opciones.parse(valor);
  escribirPrivado(archivo(), JSON.stringify(config));
  return config;
}
