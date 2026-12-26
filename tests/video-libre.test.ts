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
