import { describe, expect, it } from "vitest";
import { configuracionConsola } from "@/lib/consola-dimerso/config";
import * as enviar from "@/servicios/consola-dimerso/enviar";

describe("configuración de la consola aparte del envío", () => {
  it("enviar.ts sigue ofreciendo la misma función", () => {
    expect(enviar.configuracionConsola).toBe(configuracionConsola);
  });

  it("sin URL o con audiencia mal escrita no hay configuración", () => {
    expect(configuracionConsola({})).toBeNull();
    expect(configuracionConsola({ GEEPER_CONSOLA_URL: "https://consola.test", GEEPER_CONSOLA_AUDIENCIA: "Mal" })).toBeNull();
  });
});
