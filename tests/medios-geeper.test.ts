import { describe, expect, it } from "vitest";
import { listarMediosGeeper, nombreArchivo, type MedioGeeper } from "@/servicios/medios-geeper";

const m = (clave: string, tipo: MedioGeeper["tipo"], fecha: string, origen: MedioGeeper["origen"] = "biblioteca"): MedioGeeper =>
  ({ clave, tipo, origen, titulo: clave, fecha, url: `/x/${clave}`, miniatura: null, nombre: `${clave}.png` });

describe("lo hecho en Geeper para usar de entrada", () => {
  it("filtra por tipo y ordena de lo más nuevo a lo más viejo, juntando fuentes", async () => {
    const r = await listarMediosGeeper("image", {
      biblioteca: async () => [m("a", "image", "2026-12-01"), m("b", "audio", "2026-12-05")],
      avatares: async () => [m("c", "image", "2026-12-03", "avatares")],
    });
    expect(r.medios.map((x) => x.clave)).toEqual(["c", "a"]);
    expect(r.fallaron).toEqual([]);
  });

  it("si una fuente falla, muestra las demás y la anota", async () => {
    const r = await listarMediosGeeper("audio", {
      biblioteca: async () => [m("b", "audio", "2026-12-05")],
      voces: async () => { throw new Error("sin carpeta"); },
    });
    expect(r.medios.map((x) => x.clave)).toEqual(["b"]);
    expect(r.fallaron).toEqual(["voces"]);
  });

  it("arma un nombre de archivo con la extensión que la receta revisa", () => {
    expect(nombreArchivo("Música alegre: playa", "mp3")).toBe("musica-alegre-playa.mp3");
    expect(nombreArchivo("¡!", ".png")).toBe("archivo.png");
  });
});
