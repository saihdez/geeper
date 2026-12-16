import { describe, expect, it } from "vitest";
import { reconocerFrase, traducirError, traducirFrase } from "@/lib/frases-servidor";
import { avisoDeTrabajo } from "@/lib/avisos";
import en from "../mensajes/en/servidor.json";
import es from "../mensajes/es/servidor.json";

/** Dice una frase con los textos en inglés (lo que hace `useFraseServidor` en la pantalla). */
const enIngles = (clave: string, valores?: Record<string, string>) => {
  const t = (en.frases as Record<string, string>)[clave]!;
  return Object.entries(valores ?? {}).reduce((s, [k, v]) => s.replaceAll(`{${k}}`, v), t);
};

describe("frases del servidor (docs/PLAN-INGLES.md, I4)", () => {
  it("cada frase en español se reconoce a sí misma, sin que otra le gane", () => {
    for (const [clave, texto] of Object.entries(es.frases)) {
      // Una frase con variables se prueba con valores de ejemplo.
      const ejemplo = texto.replace(/\{(\w+)\}/g, "ejemplo");
      expect(reconocerFrase(ejemplo)?.clave, clave).toBe(clave);
    }
  });

  it("dice una frase conocida en inglés y deja la desconocida como viene", () => {
    expect(traducirFrase("Esa app no está en Media", enIngles)).toBe("That app is not in Media");
    expect(traducirFrase("Lo que nadie conoce", enIngles)).toBe("Lo que nadie conoce");
  });

  it("toma los valores de dentro de la frase y reparte las que vienen juntas con «; »", () => {
    expect(traducirFrase("No existe la escena e07", enIngles)).toBe("Scene e07 does not exist");
    expect(traducirError("titulo: Ponle un nombre; Esa app no está en Media", enIngles)).toBe("titulo: Give it a name; That app is not in Media");
  });

  it("los avisos de la campana se dicen con el idioma que les pasen", () => {
    const base = { id: "t1", nombre: "Crear el video", terminado: "2026-12-01T00:00:00Z", error: null, proyecto: { id: "p1", nombre: "Mi video" } };
    expect(avisoDeTrabajo({ ...base, estado: "hecho" }, (c, d) => `${c}|${d.nombre}|${d.proyecto}`)?.texto).toBe("terminoDe|Crear el video|Mi video");
    expect(avisoDeTrabajo({ ...base, proyecto: null, estado: "hecho" }, (c) => c)?.texto).toBe("termino");
  });

  it("el inglés y el español de los avisos tienen las mismas claves", () => {
    expect(Object.keys(en.avisos).sort()).toEqual(Object.keys(es.avisos).sort());
  });
});

describe("cifras", () => {
  it("la coma decimal pasa a punto al decir la frase en otro idioma", async () => {
    const { traducirFrase, reconocerFrase } = await import("../src/lib/frases-servidor");
    const es = (await import("../src/i18n/mensajes-es")).default.servidor.frases as Record<string, string>;
    const [clave, plantilla] = Object.entries(es).find(([, v]) => /^[^{}]*\{(\w+)\}[^{}]*$/.test(v))!;
    const variable = /\{(\w+)\}/.exec(plantilla)![1]!;
    const texto = plantilla.replace(`{${variable}}`, "32,5");
    expect(reconocerFrase(texto)?.clave).toBe(clave);
    expect(traducirFrase(texto, (_c, v) => v![variable]!)).toBe("32.5");
  });
});
