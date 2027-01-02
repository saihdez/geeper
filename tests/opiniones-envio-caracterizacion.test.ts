/** Fija qué direcciones acepta hoy el buzón (https y fuera de esta red) y lo que arma armarOpinion. */
import { describe, expect, it } from "vitest";
import { armarOpinion, BUZON_POR_DEFECTO, direccionBuzon } from "@/lib/opiniones-envio";

const ACEPTA: Record<string, boolean> = {
  localhost: false, "localhost.": false, "a.localhost": false, "impresora.local": false, "x.internal": false,
  "casa.lan": false, intranet: false, "[::1]": false, "[2001:db8::1]": false, "127.0.0.1.nip.io": false,
  "10-0-0-1.sslip.io": false, "app.10.0.0.1.example.com": false, "10.0.0.1": false, "127.0.0.1": false,
  "0.0.0.0": false, "100.64.0.1": false, "100.128.0.1": true, "169.254.1.1": false, "172.16.0.1": false,
  "172.32.0.1": true, "192.168.1.1": false, "198.18.0.1": false, "198.20.0.1": true, "224.0.0.1": false,
  "8.8.8.8": true, "1.2.3.4": true, "999.1.1.1": false, "127.1": false, "buzon.example.com": true,
  "geeper-buzon.dimerso.com": true, "a1.b2.example.org": true, "EXAMPLE.COM.": true,
};

describe("direcciones del buzón", () => {
  for (const [h, acepta] of Object.entries(ACEPTA)) {
    it(`https://${h} → ${acepta ? "se usa" : "la de siempre"}`, () => {
      expect(direccionBuzon({ GEEPER_BUZON_URL: `https://${h}` }) !== BUZON_POR_DEFECTO).toBe(acepta);
    });
  }
});

describe("armarOpinion", () => {
  const cola = { instalacion: "3f2b6a1e-1c2d-4e5f-8a9b-0c1d2e3f4a5b" };
  const f = { ocultar: [] as string[], web: false };
  const arma = (e: Record<string, unknown>, extra = {}) => armarOpinion(e as never, cola as never, { ...f, ...extra });

  it("rechaza lo que falta, con el texto para la persona", async () => {
    await expect(arma({ tipo: "voto" })).rejects.toThrow("Falta decir a qué idea te sumas.");
    await expect(arma({ tipo: "gusto", texto: "" })).rejects.toThrow("Falta decir si quedó como querías.");
    await expect(arma({ tipo: "idea", texto: "  " })).rejects.toThrow("Escribe tu mensaje antes de enviarlo.");
    await expect(arma({ tipo: "duda", texto: "" })).rejects.toThrow("Escribe tu mensaje antes de enviarlo.");
    await expect(arma({ tipo: "error", texto: "" })).rejects.toThrow("Cuéntanos qué pasó antes de enviarlo.");
  });

  it("un voto no lleva texto, contacto ni valoración", async () => {
    const o = await arma({ tipo: "voto", ref: 7, texto: "hola", contacto: "yo@x", valoracion: "bien" });
    expect(o).toMatchObject({ tipo: "voto", texto: "", ref: 7, instalacion: "3f2b6a1e-1c2d-4e5f-8a9b-0c1d2e3f4a5b" });
    expect(o).not.toHaveProperty("contacto");
    expect(o.contexto).not.toHaveProperty("valoracion");
  });

  it("un error con trabajo, pantalla y adjunto lleva todo limpio", async () => {
    const trabajo = async () => ({ tipo: "render", motor: "hyperframes", etapa: "compilar", error: "falló" });
    const o = await arma({ tipo: "error", texto: "se cayó", contacto: " yo@x ", trabajoId: "t1", pantalla: "/proyectos/abc123", adjunto: { formato: "md", texto: "registro" } }, { trabajo });
    expect(o).toMatchObject({ tipo: "error", texto: "se cayó", contacto: "yo@x", adjunto: { formato: "md", texto: "registro" } });
    expect(o.contexto).toMatchObject({ trabajo: { tipo: "render", motor: "hyperframes", etapa: "compilar", error: "falló" } });
    expect(typeof o.contexto.pantalla).toBe("string");
  });

  it("un gusto con valoración no lleva adjunto", async () => {
    const o = await arma({ tipo: "gusto", texto: "lindo", valoracion: "bien", adjunto: { formato: "md", texto: "x" } });
    expect(o).not.toHaveProperty("adjunto");
    expect(o.contexto).toHaveProperty("valoracion", "bien");
  });
});
