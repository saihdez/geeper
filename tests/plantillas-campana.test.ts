import { describe, expect, it } from "vitest";
import { DatosCampana } from "../src/lib/anuncios/esquema";
import { CALENDARIOS } from "../src/lib/paquetes/calendarios";
import { PERFILES, PRODUCTOS } from "../src/lib/paquetes/catalogo";
import { CLIENTES } from "../src/lib/paquetes/clientes";
import { construirCampana, lunesDesde, recomendado, MAX_PLATAFORMAS, sumarDias } from "../src/lib/paquetes/aplicar";
import { SECCIONES_PIEZA } from "../src/lib/paquetes/secciones";

const todas = PERFILES.map((p) => p.ubicacion);
const base = { modo: "propia" as const, plataformas: ["tiktok-infeed", "instagram-reels"], calendarioId: "lanzamiento-4", inicio: "2026-12-14", destino: "https://example.com" };

describe("plantillas de campaña", () => {
  it("cada producto × calendario × número de plataformas da una campaña válida", () => {
    for (const producto of Object.keys(PRODUCTOS) as (keyof typeof PRODUCTOS)[]) {
      for (const cal of CALENDARIOS) {
        for (let n = 1; n <= MAX_PLATAFORMAS; n++) {
          const { datos } = construirCampana({ ...base, producto, calendarioId: cal.id, plataformas: todas.slice(0, n) });
          expect(DatosCampana.safeParse(datos).success).toBe(true);
          const ids = new Set(datos.conceptos.map((c) => c.id));
          expect(ids.size).toBe(datos.conceptos.length);
          for (const e of datos.calendario) expect(ids.has(e.conceptoId)).toBe(true);
          expect(datos.calendario.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it("los clientes salen con el nombre del negocio y sin el marcador", () => {
    for (const c of CLIENTES) {
      const { datos, nombre } = construirCampana({ ...base, producto: c.producto, modo: "cliente", clienteId: c.id, negocio: "Salón Luna" });
      const json = JSON.stringify(datos);
      expect(json).not.toContain("{negocio}");
      expect(json).toContain("Salón Luna");
      expect(nombre).toContain("Salón Luna");
      expect(datos.brief.productoDimerso).toBeNull();
    }
  });

  it("las afirmaciones quedan sin aprobar hasta que la persona confirma", () => {
    const { datos } = construirCampana({ ...base, producto: "farol" });
    expect(datos.brief.afirmaciones.length).toBeGreaterThan(0);
    expect(datos.brief.afirmaciones.every((a) => !a.aprobada)).toBe(true); // hasta que la persona confirme
    expect(datos.brief.productoDimerso).toBe("farol");
  });

  it("el calendario va en orden, empieza en lunes y cubre las semanas del plan", () => {
    const { datos } = construirCampana({ ...base, producto: "booka", inicio: "2026-12-09" }); // miércoles
    const fechas = datos.calendario.map((e) => e.fecha);
    expect(fechas[0] && new Date(`${fechas[0]}T12:00:00Z`).getUTCDay()).not.toBe(0);
    expect([...fechas].sort()).toEqual(fechas);
    expect((fechas[0] ?? "") >= "2026-12-14").toBe(true);
    expect((fechas.at(-1) ?? "z") <= sumarDias("2026-12-14", 28)).toBe(true);
  });

  it("cada plataforma adapta el guion: Stories es más corto que Instagram Feed", () => {
    const g = (u: string) => construirCampana({ ...base, producto: "delfin", plataformas: [u], calendarioId: "prueba-2" }).datos.conceptos.find((c) => c.seccion === "nuevo-video")!.guion.length;
    expect(g("instagram-stories")).toBeLessThan(g("instagram-feed"));
  });

  it("el plan de lanzamiento toca secciones de Geeper distintas de Nuevo video", () => {
    const { datos } = construirCampana({ ...base, producto: "booka" });
    const secciones = new Set(datos.conceptos.map((c) => c.seccion));
    for (const s of ["nuevo-video", "avatares", "clips", "escenas-3d", "invitaciones"]) expect(secciones.has(s as never)).toBe(true);
    for (const s of secciones) expect(s in SECCIONES_PIEZA).toBe(true);
  });

  it("rechaza pedidos mal armados", () => {
    expect(() => construirCampana({ ...base, producto: "booka", plataformas: ["tiktok-infeed", "tiktok-infeed"] })).toThrow();
    expect(() => construirCampana({ ...base, producto: "booka", plataformas: ["nada"] })).toThrow();
    expect(() => construirCampana({ ...base, producto: "booka", modo: "cliente", clienteId: "delfin-mensajes", negocio: "X" })).toThrow();
    expect(() => construirCampana({ ...base, producto: "booka", modo: "cliente", clienteId: "booka-belleza" })).toThrow();
  });

  it("lo recomendado de cada caso es válido y viene listo", () => {
    for (const producto of Object.keys(PRODUCTOS) as (keyof typeof PRODUCTOS)[]) {
      const r = recomendado(producto, "propia");
      const { datos } = construirCampana({ ...base, producto, ...r, destino: r.destino || "https://example.com", confirmo: true });
      expect(datos.brief.afirmaciones.every((a) => a.aprobada && a.prueba)).toBe(true);
      expect(datos.prueba.tratamientos.length).toBeGreaterThan(0);
      expect(datos.prueba.inicio <= datos.prueba.fin).toBe(true);
    }
    for (const c of CLIENTES) {
      const r = recomendado(c.producto, "cliente", c.id);
      expect(() => construirCampana({ ...base, producto: c.producto, modo: "cliente", clienteId: c.id, negocio: "X", ...r, destino: "https://example.com" })).not.toThrow();
    }
    expect(recomendado("booka", "propia").destino).toBe("https://www.dimerso.com/es#product-booka");
  });

  it("sin enlace o con un enlace roto no se crea", () => {
    expect(() => construirCampana({ ...base, producto: "farol", destino: "" })).toThrow();
    expect(() => construirCampana({ ...base, producto: "farol", destino: "farol.cr" })).toThrow();
  });

  it("lunesDesde", () => {
    expect(lunesDesde("2026-12-14")).toBe("2026-12-14");
    expect(lunesDesde("2026-12-15")).toBe("2026-12-21");
  });
});
