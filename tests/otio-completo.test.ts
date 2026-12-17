/**
 * Fija lo que escribe aOtio con un proyecto completo (velocidad, fundido, clip corto, texto largo, voz
 * recortada, música, pistas libres, marcadores, textos y un sustituto), para poder reorganizar el código
 * sin cambiar el .otio. Si el resultado cambia a propósito, actualiza la captura con `vitest -u`.
 */
import { describe, expect, it } from "vitest";
import { pista, type Proyecto } from "@/lib/esquema";
import { aOtio } from "@/lib/otio";
import { proyectoDePrueba } from "./fixtures";

function proyectoCompleto(): Proyecto {
  const p = proyectoDePrueba();
  const visual = pista(p, "visual");
  visual.clips[0]!.velocidad = 1.5;
  visual.clips[0]!.ajuste = "cubrir";
  visual.clips[1]!.transicion = { tipo: "fundido", duracion: 10 };
  visual.clips[2]!.transicion = { tipo: "fundido", duracion: 0.4 };
  p.assets["clip-02"]!.duracion = 1; // más corto que la escena: da varias vueltas
  p.assets["clip-03"] = { ...p.assets["clip-03"]!, tipo: "imagen", duracion: undefined, ruta: "assets/clip-03.png" };
  p.escenas.e01!.texto = "Un texto bastante largo para que la nota del marcador se recorte. ".repeat(3);
  p.escenas.e02!.recortes = [{ inicio: 3.5, fin: 4, motivo: "palabras" }];
  p.assets.musica = { ...p.assets.voz!, id: "musica", ruta: "assets/musica.mp3", duracion: 5 };
  p.pistas.push({ id: "musica", tipo: "audio", clips: [{ id: "m1", asset: "musica", rango: { inicio: 1, duracion: 60 }, volumen: 0.2 }] });
  p.assets.sfx = { ...p.assets.voz!, id: "sfx", ruta: "assets/sfx.wav", duracion: 2 };
  p.pistas.push({
    id: "efectos", tipo: "audio",
    clips: [
      { id: "s2", asset: "sfx", rango: { inicio: 0, duracion: 1 }, inicio: 5, volumen: 0.5 },
      { id: "s1", asset: "sfx", rango: { inicio: 0, duracion: 2 }, inicio: 1 },
    ],
  });
  p.pistas.push({ id: "capa", tipo: "video", clips: [{ id: "c1", asset: "clip-01", rango: { inicio: 0, duracion: 2 }, inicio: 2, velocidad: 2, opacidad: 0.5 }] });
  p.marcadores = [
    { id: "k1", tiempo: 1, nombre: "corte", tipo: "corte" },
    { id: "k2", tiempo: 2, nombre: "pulso", tipo: "pulso" },
    { id: "k3", tiempo: 3, nombre: "nota", tipo: "nota" },
  ];
  p.textos = [{ id: "t1", texto: "Hola", inicio: 1, duracion: 2, estilo: "titulo", posicion: "centro" }];
  return p;
}

describe("aOtio con un proyecto completo", () => {
  it("el .otio completo no cambia", () => {
    expect(aOtio(proyectoCompleto(), "/datos/mi proyecto", { "clip-03": "/tmp/clip-03.png" })).toMatchSnapshot();
  });

  it("las pistas libres van con sus huecos y la música se recorta a las escenas", () => {
    const pistas = (aOtio(proyectoCompleto(), "/d").tracks as { children: { name: string; children: { OTIO_SCHEMA: string; name: string }[] }[] }).children;
    expect(pistas.map((x) => x.name)).toEqual(["Visual", "Voz", "Música", "Efectos efectos", "Superposición capa"]);
    expect(pistas[3]!.children.map((c) => c.OTIO_SCHEMA)).toEqual(["Gap.1", "Clip.2", "Gap.1", "Clip.2"]);
    expect(pistas[3]!.children.filter((c) => c.OTIO_SCHEMA === "Clip.2").map((c) => c.name)).toEqual(["s1", "s2"]);
  });
});
