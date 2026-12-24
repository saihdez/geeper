/** Fija lo que contextoDeMemoria arma para cada uso, con memoria llena, a medias y vacía. */
import { describe, expect, it } from "vitest";
import { contextoDeMemoria, PARA_QUE } from "@/lib/memoria";

const dato = (id: string, tipo: string, texto: string, vence?: string) => ({ id, tipo, texto, anotado: "2026-12-01", ...(vence ? { vence } : {}) });
const llena = {
  datos: [dato("1", "precio", "Corte a 5000"), dato("2", "noHago", "Tintes"), dato("3", "oferta", "2x1", "2026-12-10"), dato("4", "horario", "L a V")],
  voz: { suena: ["cercano"], usa: ["mae"], nunca: ["barato"] },
  diferencia: { aQuien: "Gente ocupada", que: "verse bien", cuesta: "tiempo", hago: "cortes rápidos", consiga: "lucir", otros: "", yo: "", pruebas: "" },
};
const medias = {
  datos: [dato("2", "noHago", "Tintes")],
  voz: { suena: [], usa: [], nunca: [] },
  diferencia: { aQuien: "", que: "", cuesta: "tiempo", hago: "", consiga: "", otros: "", yo: "", pruebas: "" },
};
const vacia = { datos: [] };

describe("contextoDeMemoria", () => {
  for (const [nombre, m] of Object.entries({ llena, medias, vacia })) {
    it(`memoria ${nombre}: cada uso arma lo mismo que hoy`, () => {
      const r = Object.fromEntries(PARA_QUE.map((p) => [p, contextoDeMemoria(m as never, "Barbería", "2026-12-17", p)]));
      expect(r).toMatchSnapshot();
    });
  }
});
