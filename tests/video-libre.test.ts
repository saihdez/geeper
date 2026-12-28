import { describe, expect, it } from "vitest";
import { sugerirVideo, VIDEO_LIBRE } from "@/lib/video-libre";
import { obtenerPlantilla } from "@/lib/plantillas";
import { compilar } from "@/lib/compilador";
import { proyectoDePrueba } from "./fixtures";

describe("Videos sin negocio", () => {
  it("interpreta un clip y muestra la duración disponible", () => {
    expect(sugerirVideo("Clip horizontal de 5 segundos de una ballena")).toMatchObject({ clip: true, formato: "16:9", tomas: 1 });
    expect(sugerirVideo("Una toma cuadrada de 30s")).toMatchObject({ clip: true, formato: "1:1", tomas: 3 });
    expect(sugerirVideo("Video sin narración de 8 s")).toMatchObject({ clip: true, tomas: 2 });
  });
  it("filma lo que se ve pasar aunque no diga «clip»", () => {
    for (const s of ["un gato corre en un techo y salta a una piscina", "un niño en bicicleta", "Quiero un gato saltando a una piscina desde un techo", "Un perro persigue una pelota en la playa", "a kid riding a bike"]) {
      expect(sugerirVideo(s), s).toMatchObject({ clip: true, tomas: 2 });
    }
    for (const s of ["Cinco razones para correr", "Un consejo: nada te detiene", "Por qué los gatos saltan tan alto", "Explica cómo un gato salta", "Una rutina de 60 segundos para quien corre", "El precio cae en enero"]) {
      expect(sugerirVideo(s), s).toMatchObject({ clip: false });
    }
  });
  it("distingue una explicación narrada y sugiere el acabado", () => {
    expect(sugerirVideo("Explica cómo grabar un clip en 3D")).toMatchObject({ clip: false, estilo: "3d" });
    expect(sugerirVideo("Documental cinematográfico horizontal")).toMatchObject({ clip: false, estilo: "real", formato: "16:9" });
    expect(sugerirVideo("Viaje animado")).toMatchObject({ estilo: "equilibrado" });
  });
  it("compila sin identidad guardada, rótulo comercial ni tiempo extra", async () => {
    const { datos } = await obtenerPlantilla(VIDEO_LIBRE);
    const p = proyectoDePrueba();
    p.plantilla = VIDEO_LIBRE;
    const r = compilar(p, datos, "/tmp/mezcla.wav", "/tmp/p");
    expect(r.total).toBe(r.inicioTarjeta);
    expect(r.html).not.toMatch(/id="(?:marca|cierre)"|Dimerso|#cierre \.cta",/);
    expect(r.cajas.some(c => /marca|tarjeta final/.test(c.nombre))).toBe(false);
  });
});

it.each(["El gato salta", "La gata salta", "Los gatos saltan", "The cat jumps"])("reconoce la acción sin depender del artículo en %s", inicio => {
  expect(sugerirVideo(inicio).clip).toBe(true);
});
it("prioriza la voz pedida y conserva la duración original para avisar de ajustes", () => {
  expect(sugerirVideo("Una escena de 10 segundos con narración").clip).toBe(false);
  expect(sugerirVideo("A 10 second shot with narration").clip).toBe(false);
  expect(sugerirVideo("Una toma de 7 segundos")).toMatchObject({ segundos: 7, tomas: 2 });
  expect(sugerirVideo("Clip sin voz de 30 s")).toMatchObject({ segundos: 30, tomas: 3 });
});

it.each([["una toma de siete segundos",7],["clip de 7,5 segundos",7.5],["clip de 1 minuto y 5 segundos",65],["one minute",60],["0.5 min",30],["toma de diez segundos",10]])("conserva la duración en %s", (texto,n) => {
  expect(sugerirVideo(texto).segundos).toBe(n);
});
it("distingue indicaciones de voz opuestas de una simple negación", () => {
  expect(sugerirVideo("clip con narración pero sin voz").contradiccion).toBe(true);
  expect(sugerirVideo("a clip with no voiceover").contradiccion).toBe(false);
  expect(sugerirVideo("Tutorial sin narración").contradiccion).toBe(false);
});
it("no toma el plural de uno como una duración", () => {
  expect(sugerirVideo("unos gatos en un jardín").segundos).toBe(0);
});

it.each(["Video sin locución", "No quiero narración", "A video without voiceover", "A video with no narration"])("respeta el pedido de silencio en %s", texto => {
  expect(sugerirVideo(texto)).toMatchObject({ clip: true, contradiccion: false });
});

it("solo suma segundos cuando forman parte de la misma duración", () => {
  expect(sugerirVideo("Un minuto con una intro de 5 segundos").segundos).toBe(60);
  expect(sugerirVideo("1 min 30 s").segundos).toBe(90);
  expect(sugerirVideo("One minute and ten seconds").segundos).toBe(70);
});
