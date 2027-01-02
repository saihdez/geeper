import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import en from "../mensajes/en/invitaciones.json";
import es from "../mensajes/es/invitaciones.json";
import { claridadDe, fraseHecha } from "@/lib/webs/claridad";
import { OBJETIVOS, Web, type Datos, type IdObjetivo, type IdTipo, type Seccion } from "@/lib/webs/esquema";
import { pendientes } from "@/lib/webs/revisar";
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

  it("dice qué falta para que alguien se decida, según lo que busca la web", () => {
    const negocio = { nombre: "La Espiga", preset: "restaurante" as const, idioma: "es", whatsapp: "88888888" };
    const falta = (objetivo: IdObjetivo, secciones: Seccion[], libre?: boolean) =>
      pendientes(Web.parse({ version: 1, id: "espiga", negocio, objetivo, estilo: { tema: "limpio" }, secciones, libre, actualizada: "" }))
        .map((p) => p.clave).filter((c) => c.startsWith("sin") && c !== "sinPuntos");
    const items = [{ titulo: "¿Hacen envíos?", texto: "Sí, en Heredia." }];
    const portada = seccion("portada", { titulo: "Pan de masa madre" });
    expect(falta("vender", [portada])).toEqual(["sinBoton", "sinPrecio", "sinDudas"]);
    expect(falta("vender", [seccion("portada", { boton: "Pide ya" }), seccion("precios", { items }), seccion("preguntas", { items })])).toEqual([]);
    expect(falta("evento", [portada])).toEqual(["sinBoton"]);
    expect(falta("vender", [portada], true)).toEqual([]);
    // Una web recién creada ya trae botón.
    for (const o of OBJETIVOS) expect(falta(o, seccionesIniciales(negocio, o))).not.toContain("sinBoton");
    for (const m of [es, en]) for (const c of ["sinBoton", "sinPrecio", "sinDudas"] as const) expect(m.webPublicar.pendiente[c].length).toBeGreaterThan(20);
  });
});
