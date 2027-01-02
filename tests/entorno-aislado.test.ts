/** Las pruebas no heredan los datos ni la consola reales de la app desde la que se lanzan (vitest.config.ts). */
import { expect, it } from "vitest";
import { configuracionConsola } from "@/lib/consola-dimerso/config";
import { cargarConfigDeArchivos } from "@/servicios/consola-dimerso/enviar";

it("no quedan las variables de la app de escritorio", () => {
  expect(process.env.GEEPER_ESCRITORIO).toBeUndefined();
});

it("un worker de prueba no puede escribirle a la consola real, aunque haya .env.local", () => {
  const env = { ...process.env };
  cargarConfigDeArchivos(process.cwd(), env);
  expect(configuracionConsola(env)).toBeNull();
});
