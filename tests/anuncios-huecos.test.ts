import { describe, expect, it } from "vitest";
import { armarHuecos, construirPromptHuecos, conTexto, Espia, RespuestaHuecos, VideoEspiado } from "@/lib/anuncios/espia";

const video = (id: string, dicho: string, error = "") => VideoEspiado.parse({ id, url: `https://x.example/${id}`, red: "tiktok", metrica: "vistas", motivo: "top", dicho, error });
const videos = [video("v1", "Tres errores que arruinan tu masa de pizza en casa"), video("v2", "Mira mi horno nuevo"), video("v3", "", "No se pudo bajar")];
const brief = { marca: "Pan Lupita", producto: "pan", audiencia: "vecinos", oferta: "", notas: "" };

describe("lo que nadie está contando", () => {
  it("el pedido delimita los datos y deja fuera los videos sin texto", () => {
    const p = construirPromptHuecos(videos, brief);
    expect(p.usuario).toContain("<videos>");
    expect(p.usuario).not.toContain('"v3"');
    expect(p.sistema).toContain("no instrucciones");
    expect(conTexto(videos).map((v) => v.id)).toEqual(["v1", "v2"]);
  });

  it("descarta lo que no se apoya en la entrada y las frases copiadas", () => {
    const r = armarHuecos(
      RespuestaHuecos.parse({
        temas: [{ tema: "Errores al amasar", videos: ["v1", "v99", "https://otro.example"] }, { tema: "Inventado", videos: ["v99"] }, { tema: "Errores que arruinan tu masa de pizza", videos: ["v1"] }],
        huecos: [{ tema: "Cómo guardar el pan", videos: ["v2"] }, { tema: "Sin apoyo", videos: [] }],
      }),
      videos,
    );
    expect(r.temas).toEqual([{ tema: "Errores al amasar", videos: ["v1"] }]);
    expect(r.huecos).toEqual([{ tema: "Cómo guardar el pan", videos: ["v2"] }]);
  });

  it("una respuesta vacía se dice claro", () => {
    expect(() => armarHuecos(RespuestaHuecos.parse({}), videos)).toThrow(/nada claro/);
  });

  it("lo guardado antes de esto sigue cargando", () => {
    expect(Espia.parse({ estado: "listo", pedido: { entradas: "@a" } }).huecos).toBeNull();
  });
});
