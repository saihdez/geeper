/** Geeper sirve sin ser Dimerso, sin empresa y fuera de Costa Rica. */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { datosDeNegocio } from "@/lib/estilo-negocio";
import { PerfilNegocio, perfilGenerico } from "@/lib/perfil";
import { PLANTILLAS_INICIALES } from "@/lib/plantillas";
import { cierreCon, ESTILO_INICIAL, valoresPara } from "@/lib/presets";
import { PLANTILLAS_PARA_TODOS, sinMarcaAjena } from "@/lib/sembrar-plantillas";
import { numeroWhatsapp, paisDelEquipo } from "@/lib/webs/contacto";

const neutro = PLANTILLAS_INICIALES.find((p) => p.slug === ESTILO_INICIAL)!;
const viejo = { nombre: "Dimerso", datos: { ...neutro.datos, marca: { texto: "Dimerso", logo: null }, cta: "Síguenos para más", tarjetaFinal: { titulo: "Dimerso", duracion: 2.8 } } };

describe("estilos de partida", () => {
  it("el neutro no lleva marca, y es el único que se reparte", () => {
    expect(PLANTILLAS_PARA_TODOS.map((p) => p.nombre)).toEqual(["Neutro"]);
    expect(neutro.datos).toMatchObject({ marca: { texto: "", logo: null }, cta: "", tarjetaFinal: { titulo: "", duracion: 0 } });
  });

  it("el que ya estaba guardado con «Dimerso» se limpia, salvo que sea suyo o lo haya cambiado", () => {
    expect(sinMarcaAjena(viejo, ["Café Luna"])).toMatchObject({ nombre: "Neutro", datos: { marca: { texto: "" }, cta: "", tarjetaFinal: { duracion: 0 } } });
    expect(sinMarcaAjena(viejo, ["Café Luna", "dimerso"])).toBeNull();
    expect(sinMarcaAjena({ ...viejo, datos: { ...viejo.datos, marca: { texto: "Mi canal", logo: null } } }, [])).toBeNull();
    expect(sinMarcaAjena(neutro, [])).toBeNull();
  });

  it("con nombre, el estilo del perfil lleva su tarjeta final; sin nombre, sólo sus colores", () => {
    const con = datosDeNegocio(PerfilNegocio.parse({ nombre: "Ana", preset: "creador", enlace: "-" }), neutro.datos);
    expect(con).toMatchObject({ marca: { texto: "Ana" }, cta: "Sígueme para más", tarjetaFinal: { titulo: "Ana", duracion: 2.8 } });
    const sin = { ...perfilGenerico(), colores: { principal: "#112233" } };
    expect(valoresPara(sin, "nuevo-video").estilo).not.toBe(ESTILO_INICIAL);
    expect(datosDeNegocio(sin, neutro.datos)).toMatchObject({ marca: { texto: "" }, tarjetaFinal: { titulo: "", duracion: 0 } });
    expect(cierreCon("Ana", { titulo: "x", duracion: 4 })).toEqual({ titulo: "Ana", duracion: 4 });
  });
});

describe("WhatsApp de cualquier país", () => {
  it("un número local toma el código del país; uno completo queda igual", () => {
    expect(numeroWhatsapp("55 1234 5678", "mx")).toBe("525512345678");
    expect(numeroWhatsapp("5512 3456", "gt")).toBe("50255123456");
    expect(numeroWhatsapp("8888 7777", "cr")).toBe("50688887777");
    expect(numeroWhatsapp("+1 305 555 0100", "mx")).toBe("13055550100");
    expect(numeroWhatsapp("50688887777", "mx")).toBe("50688887777");
    expect(numeroWhatsapp("1234", "mx")).toBeNull();
  });

  it("el país sale de la hora del equipo; la de Guatemala en Windows no dice cuál es", () => {
    expect(paisDelEquipo("America/Bogota", "en-US")).toBe("co");
    expect(paisDelEquipo("America/Guatemala", "es-CR")).toBe("cr");
    expect(paisDelEquipo("UTC", "es")).toBeUndefined();
  });
});

it("los textos de la interfaz no dan por hecho que la persona es Dimerso", () => {
  // «queEs» dice quién hace Geeper.
  const quienLoHace = '"queEs"';
  for (const idioma of ["es", "en"]) {
    const dir = path.join(process.cwd(), "mensajes", idioma);
    const archivos = fs.readdirSync(dir, { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".json")).map((f) => path.join(dir, f));
    const malas = [`${dir}.json`, ...archivos].flatMap((f) => fs.readFileSync(f, "utf8").split("\n"))
      .filter((l) => /\bdimerso\b/i.test(l.slice(l.indexOf(":"))) && !l.includes(quienLoHace));
    expect(malas).toEqual([]);
  }
});
