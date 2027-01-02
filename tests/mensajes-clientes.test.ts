import { describe, expect, it } from "vitest";
import { enlaceCorreo } from "@/lib/mensajes-clientes";
import { armarMensajes, promptMensajes, type DatosMensajes } from "@/servicios/mensajes-clientes-ia";

const base: DatosMensajes = { guion: "Hoy horneamos pan de muerto.", negocio: "Pan Lupita", enlace: "https://pan.example" };
const m = (extra = "") => ({ asunto: "Hay pan nuevo", correo: `Ven a conocerlo. ${extra}`, whatsapp: "Ven por tu pan." });
const crudo = (...ms: object[]) => `claro: ${JSON.stringify({ mensajes: ms })}`;

describe("avisa a tus clientes", () => {
  it("el pedido prohíbe inventar y no lleva el enlace", () => {
    const p = promptMensajes(base);
    expect(p).toContain("No inventes precios, fechas");
    expect(p).toContain("Pan Lupita");
    expect(p).not.toContain("pan.example");
  });

  it("devuelve los 3 con el enlace pegado por el código y sin los del modelo", () => {
    const r = armarMensajes(crudo(m("Mira https://otro.example"), m(), m()), base);
    expect(r.map((x) => x.tipo)).toEqual(["anuncio", "recordatorio", "ultimo"]);
    expect(r[0]!.correo).toBe("Ven a conocerlo. Mira\n\nhttps://pan.example");
    expect(r[2]!.whatsapp).toBe("Ven por tu pan.\n\nhttps://pan.example");
  });

  it("sin perfil ni enlace no firma ni pega nada", () => {
    const d = { guion: base.guion };
    expect(promptMensajes(d)).toContain('"negocio":""');
    expect(armarMensajes(crudo(m(), m(), m()), d)[0]!.correo).toBe("Ven a conocerlo.");
  });

  it("rechaza precios y urgencias que el video no dice, y acepta los que sí", () => {
    expect(() => armarMensajes(crudo(m(), m(), m("Se acaba hoy.")), base)).toThrow(/se acaba/);
    expect(() => armarMensajes(crudo(m("Con 20% menos."), m(), m()), base)).toThrow(/20%/);
    expect(armarMensajes(crudo(m("Cuesta $25."), m(), m()), { ...base, guion: "El pan cuesta $25." })).toHaveLength(3);
  });

  it("una respuesta mal formada se dice claro", () => {
    expect(() => armarMensajes("no sé", base)).toThrow(/3 mensajes/);
    expect(() => armarMensajes(crudo(m()), base)).toThrow(/3 mensajes/);
  });

  it("abre el correo sin destinatario", () => {
    expect(enlaceCorreo({ asunto: "Pan & café", correo: "Hola\nven" })).toBe("mailto:?subject=Pan%20%26%20caf%C3%A9&body=Hola%0Aven");
  });
});
