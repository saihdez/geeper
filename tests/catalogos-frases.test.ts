/** Las frases de catálogos y avisos (Workflows, Media, Programas, Juegos, Clips…) en inglés: frases/catalogos.json de cada idioma. */
import { describe, expect, it } from "vitest";
import { reconocerFrase, traducirError } from "@/lib/frases-servidor";
import { bloqueo } from "@/lib/workflows";
import { textoFaltaArchivo } from "@/lib/workflows-texto";
import { recetaEnIdioma } from "@/lib/hub-comfy";
import { fichaApp } from "@/lib/ficha-apps";
import en from "../mensajes/en/frases/catalogos.json";
import es from "../mensajes/es/frases/catalogos.json";
import enServidor from "../mensajes/en/servidor.json";

const variables = (t: string) => [...t.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!).sort();
const frases = { ...enServidor.frases, ...en } as Record<string, string>;
/** Dice una frase con los textos en inglés (lo que hace `useFraseServidor` en la pantalla). */
const enIngles = (clave: string, valores?: Record<string, string>) =>
  Object.entries(valores ?? {}).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, v), frases[clave]!);

describe("frases de catálogos en inglés", () => {
  it("el inglés tiene las mismas claves y las mismas variables que el español", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(es).sort());
    for (const [clave, texto] of Object.entries(es)) expect(variables((en as Record<string, string>)[clave]!), clave).toEqual(variables(texto));
  });

  it("cada frase se reconoce a sí misma, sin que otra le gane", () => {
    for (const [clave, texto] of Object.entries(es)) {
      const r = reconocerFrase(texto.replace(/\{(\w+)\}/g, "ejemplo"));
      // Un texto idéntico en otro grupo (misma frase dicha igual) también vale.
      expect(r?.clave === clave || (r && frases[r.clave] === (en as Record<string, string>)[clave]), clave).toBeTruthy();
    }
  });

  it("dice el bloqueo de una receta con código de la comunidad, con su motivo", () => {
    const w = { local: true, complementos: ["no-existe-en-la-lista-revisada"] } as Parameters<typeof bloqueo>[0];
    const dicho = bloqueo(w, (m) => traducirError(m, enIngles));
    expect(dicho).toContain("(it is not on the reviewed list)");
    expect(traducirError(dicho!, enIngles)).toBe("It uses community code that Geeper does not install for safety: no-existe-en-la-lista-revisada (it is not on the reviewed list).");
  });

  it("dice lo que falta subir y los pasos de una corrida", () => {
    const falta = textoFaltaArchivo(["image", "video"], "en", (t) => traducirError(t, enIngles));
    expect(falta).toBe("Falta subir your image and your video.");
    expect(traducirError(`${falta} Esta receta no trae un ejemplo y lo necesita para empezar.`, enIngles)).toBe("You need to upload your image and your video. This recipe does not come with an example and needs one to start.");
    expect(traducirError("Bajando modelos (2 de 3): 1.2 de 4.5 GB", enIngles)).toBe("Downloading models (2 of 3): 1.2 of 4.5 GB");
    expect(traducirError("Esperando la tarjeta (la tiene: comfyui x)", enIngles)).toBe("Waiting for the graphics card (in use by: comfyui x)");
  });

  it("las recetas y las fichas propias salen en inglés", async () => {
    const w = { titulo: "Texto a imagen", descripcion: "Descripción", original: "Text to Image", descripcionOriginal: "Description" };
    expect(recetaEnIdioma(w, "es")).toBe(w);
    expect(recetaEnIdioma(w, "en")).toMatchObject({ titulo: "Text to Image", descripcion: "Description", original: null });
    expect((await fichaApp("avnac", "en"))?.titular).toBe("Design covers, posters and pieces for social media.");
    expect((await fichaApp("avnac"))?.titular).toBe("Diseña portadas, pósters y piezas para redes.");
  });
});
