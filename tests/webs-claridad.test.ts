import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import en from "../mensajes/en/invitaciones.json";
import es from "../mensajes/es/invitaciones.json";
import { claridadDe, fraseHecha } from "@/lib/webs/claridad";
import type { Datos, IdTipo } from "@/lib/webs/esquema";
import { textoBoton, seccionesIniciales } from "@/lib/webs/textos";

const seccion = (tipo: IdTipo, datos: Datos) => ({ id: tipo, tipo, variante: "", datos });

describe("claridad de los textos de una web", () => {
  it("encuentra frases hechas tal como están escritas, sin confundir palabras parecidas", () => {
    expect(fraseHecha("Somos Líderes en pan")).toBe("Líderes en");
    expect(fraseHecha("Llevamos tu negocio al siguiente nivel")).toBe("Llevamos tu negocio al siguiente nivel");
    expect(fraseHecha("Todo al alcance de tu mano.")).toBe("al alcance de tu mano");
    expect(fraseHecha("Pan de masa madre, horneado a las 5 en Heredia")).toBeNull();
    expect(fraseHecha("Elevated terrace")).toBeNull();
  });

  it("avisa una sola cosa por sección, primero la que más estorba", () => {
    expect(claridadDe(seccion("portada", { titulo: "x".repeat(90), boton: "uno dos tres cuatro cinco" }))).toEqual({ clave: "portadaLarga" });
    expect(claridadDe(seccion("llamado", { titulo: "La mejor calidad", boton: "uno dos tres cuatro cinco" }))?.clave).toBe("botonLargo");
    expect(claridadDe(seccion("beneficios", { items: [{ titulo: "Pan", texto: "Marcamos la diferencia." }] }))).toEqual({ clave: "fraseHecha", frase: "Marcamos la diferencia" });
  });

  it("los textos de partida pasan su propia revisión y dicen la ciudad una vez, junto a la descripción", () => {
    const n = { nombre: "La Espiga", preset: "restaurante" as const, idioma: "es", ciudad: "Heredia", whatsapp: "88888888", descripcion: "Pan de masa madre" };
    for (const objetivo of ["escriban", "vender", "mostrar", "lanzamiento", "evento"] as const) {
      const s = seccionesIniciales(n, objetivo);
      expect(s.map(claridadDe).filter(Boolean)).toEqual([]);
      expect(s[1]!.datos.texto).toBe("Pan de masa madre. Estamos en Heredia.");
      expect(s[1]!.datos.sobretitulo).not.toContain("Heredia");
      expect(s[0]!.datos.boton!.length).toBeLessThanOrEqual(textoBoton(objetivo, true).length);
    }
    expect(seccionesIniciales({ ...n, descripcion: "Pan en Heredia." }, "escriban")[1]!.datos.texto).toBe("Pan en Heredia.");
  });

  it("cada aviso se dice en los dos idiomas, con el texto que hay que cambiar", () => {
    for (const [locale, m] of [["es", es], ["en", en]] as const) {
      const t = createTranslator({ locale, messages: m, namespace: "webPublicar.pendiente", onError: (e) => { throw e; } });
      expect(t("portadaLarga", { nombre: "Portada", frase: "" }).length).toBeGreaterThan(20);
      expect(t("botonLargo", { nombre: "Portada", frase: "Escríbenos ya" })).toContain("«Escríbenos ya»");
      expect(t("fraseHecha", { nombre: "Portada", frase: "la mejor calidad" })).toMatch(/«Portada».*«la mejor calidad»/);
    }
  });
});
