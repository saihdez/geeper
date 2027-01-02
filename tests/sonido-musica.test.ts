/** «Cómo suena la música» y «Repetir un pedazo» (ideas de Mystify, docs/HEREDADO.md). */
import { describe, expect, it } from "vitest";
import { aplicarEdicion, Edicion } from "@/lib/ediciones";
import { validarProyecto, type Proyecto } from "@/lib/esquema";
import { planMezcla } from "@/lib/mezcla";
import { cerrarPedazo, momento, pedazoEnDuracion } from "@/lib/repetir";
import es from "../mensajes/es/paneles.json";
import { filtroSonido, SONIDOS_MUSICA } from "@/lib/sonido-musica";
import { proyectoDePrueba } from "./fixtures";

function conMusica(): Proyecto {
  const p = proyectoDePrueba();
  const voz = Object.values(p.assets).find((a) => a.tipo === "audio")!;
  p.assets.musica = { ...voz, id: "musica", ruta: "assets/musica.ogg", duracion: 60 };
  p.pistas = [...p.pistas.filter((x) => x.id !== "musica"), { id: "musica", tipo: "audio", clips: [{ id: "musica-1", asset: "musica", rango: { inicio: 0, duracion: 60 }, volumen: 0.15 }] }];
  return validarProyecto(p);
}
const clip = (p: Proyecto) => p.pistas.find((x) => x.id === "musica")!.clips[0]!;

describe("cómo suena la música", () => {
  it("cada sonido entra en la música antes del volumen, y sólo en la música", () => {
    const base = planMezcla(conMusica(), "/d", 10, true).filtro;
    for (const sonido of SONIDOS_MUSICA) {
      const p = aplicarEdicion(conMusica(), Edicion.parse({ tipo: "fijarSonidoMusica", sonido }));
      const con = planMezcla(p, "/d", 10, true).filtro;
      expect(con).toContain(`${filtroSonido(sonido)},volume=0.150[mus]`);
      expect(con.replace(`${filtroSonido(sonido)},`, "")).toBe(base);
      expect(es.musica.sonido[sonido] && es.musica.sonido[`${sonido}Ayuda`]).toBeTruthy();
    }
  });

  it("«como es» la deja igual que antes, sin rastro en el proyecto", () => {
    const con = aplicarEdicion(conMusica(), { tipo: "fijarSonidoMusica", sonido: "agua" });
    const sin = aplicarEdicion(con, { tipo: "fijarSonidoMusica", sonido: null });
    expect(clip(sin)).toEqual(clip(conMusica()));
    expect(clip(aplicarEdicion(con, { tipo: "fijarMusica", inicio: 2 })).sonido).toBe("agua");
  });

  it("sin música lo dice claro, y un sonido desconocido no entra", () => {
    const p = conMusica();
    p.pistas = p.pistas.filter((x) => x.id !== "musica");
    expect(() => aplicarEdicion(p, { tipo: "fijarSonidoMusica", sonido: "sala" })).toThrow(/no tiene música/);
    expect(Edicion.safeParse({ tipo: "fijarSonidoMusica", sonido: "volume=9" }).success).toBe(false);
  });
});

describe("repetir un pedazo", () => {
  it("se puede marcar en los dos sentidos y no acepta uno muy corto", () => {
    expect(cerrarPedazo(3, 7)).toEqual({ desde: 3, hasta: 7 });
    expect(cerrarPedazo(7, 3)).toEqual({ desde: 3, hasta: 7 });
    expect(cerrarPedazo(3, 3.2)).toBeNull();
  });

  it("si el video se acorta, el pedazo se ajusta o se deja", () => {
    expect(pedazoEnDuracion({ desde: 3, hasta: 7 }, 5)).toEqual({ desde: 3, hasta: 5 });
    expect(pedazoEnDuracion({ desde: 3, hasta: 7 }, 3.1)).toBeNull();
    expect(pedazoEnDuracion({ desde: 3, hasta: null }, 20)).toEqual({ desde: 3, hasta: null });
  });

  it("dice el momento con décimas", () => {
    expect([momento(0), momento(7.46), momento(59.96), momento(83.2)]).toEqual(["0:00.0", "0:07.5", "1:00.0", "1:23.2"]);
  });
});
