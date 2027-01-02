import { describe, expect, it } from "vitest";
import { DatosCampana } from "../src/lib/anuncios/esquema";
import { CALENDARIOS } from "../src/lib/paquetes/calendarios";
import { infoProducto, PERFILES, type InfoProducto } from "../src/lib/paquetes/catalogo";
import { construirCampana, lunesDesde, recomendado, MAX_PLATAFORMAS, sumarDias } from "../src/lib/paquetes/aplicar";
import { SECCIONES_PIEZA } from "../src/lib/paquetes/secciones";
import { fichaDeRepo } from "../src/lib/productos";

const todas = PERFILES.map((p) => p.ubicacion);
const base = { modo: "propia" as const, plataformas: ["tiktok-infeed", "instagram-reels"], calendarioId: "lanzamiento-4", inicio: "2026-12-14", destino: "https://example.com" };

/** Un repo con README y package.json, como los que la persona suma en ShadyAI. */
const agenda = infoProducto(fichaDeRepo("agenda-pro", {
  readme: "# Agenda Pro\n\nReservas en línea para negocios de servicios.\n\n## Funciones\n\n- Tus clientes reservan desde una página pública\n- Recordatorios por correo antes de cada cita\n- Reportes de las citas de la semana\n",
  paquete: JSON.stringify({ name: "agenda-pro", homepage: "https://agenda.example.com", keywords: ["reservas", "citas"] }),
}));
/** Un repo sin README: sólo su nombre. */
const pelado = infoProducto(fichaDeRepo("herramienta", {}));
/** Un repo que trae sus textos escritos (geeper-producto.json). */
const escrito = infoProducto(fichaDeRepo("tienda", {
  escrito: JSON.stringify({
    nombre: "Tienda Sol", que: "Vende en línea.", destino: "https://sol.example.com", recomendadas: ["facebook-feed"],
    temas: [{ id: "uno", nombre: "Vende más", gancho: "¿Vendes poco?", promesa: "Tienda Sol vende por ti.", cta: "Conoce Tienda Sol", afirmaciones: [{ id: "af-uno", texto: "Tienda Sol vende en línea" }] }],
    clientes: [{ id: "tienda-ropa", nombre: "Tienda de ropa", que: "Una tienda de ropa.", audiencia: "Gente de la zona.", temas: [{ id: "c1", nombre: "Ropa", gancho: "Nueva ropa en {negocio}", promesa: "Compra en {negocio}.", cta: "Compra", afirmaciones: [{ id: "af-c1", texto: "{negocio} vende ropa" }] }] }],
  }),
}));
const PRODUCTOS: InfoProducto[] = [agenda, pelado, escrito];

describe("plantillas de campaña", () => {
  it("cada producto × calendario × número de plataformas da una campaña válida", () => {
    for (const info of PRODUCTOS) {
      for (const cal of CALENDARIOS) {
        for (let n = 1; n <= MAX_PLATAFORMAS; n++) {
          const { datos } = construirCampana({ ...base, producto: info.id, calendarioId: cal.id, plataformas: todas.slice(0, n) }, info);
          expect(DatosCampana.safeParse(datos).success).toBe(true);
          const ids = new Set(datos.conceptos.map((c) => c.id));
          expect(ids.size).toBe(datos.conceptos.length);
          for (const e of datos.calendario) expect(ids.has(e.conceptoId)).toBe(true);
          expect(datos.calendario.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it("los temas salen de las funciones del README, y los escritos en el repo se usan tal cual", () => {
    expect(agenda.temas.map((t) => t.afirmaciones[0]!.texto)).toEqual([
      "Agenda Pro: tus clientes reservan desde una página pública",
      "Agenda Pro: recordatorios por correo antes de cada cita",
      "Agenda Pro: reportes de las citas de la semana",
    ]);
    expect(agenda.destino).toBe("https://agenda.example.com");
    expect(agenda.etiquetas).toEqual(["#AgendaPro", "#Reservas", "#Citas"]);
    expect(pelado.temas).toHaveLength(1);
    expect(escrito.temas.map((t) => t.id)).toEqual(["uno"]);
    expect(escrito.clientes.map((c) => c.id)).toEqual(["tienda-ropa"]);
  });

  it("los clientes salen con el nombre del negocio y sin el marcador", () => {
    for (const info of PRODUCTOS) {
      for (const c of info.clientes) {
        const { datos, nombre } = construirCampana({ ...base, producto: info.id, modo: "cliente", clienteId: c.id, negocio: "Salón Luna" }, info);
        const json = JSON.stringify(datos);
        expect(json).not.toContain("{negocio}");
        expect(json).toContain("Salón Luna");
        expect(nombre).toContain("Salón Luna");
        expect(datos.brief.productoDimerso).toBeNull();
      }
    }
  });

  it("las afirmaciones quedan sin aprobar hasta que la persona confirma", () => {
    const { datos } = construirCampana({ ...base, producto: "agenda-pro" }, agenda);
    expect(datos.brief.afirmaciones.length).toBeGreaterThan(0);
    expect(datos.brief.afirmaciones.every((a) => !a.aprobada)).toBe(true);
    expect(datos.brief.productoDimerso).toBe("agenda-pro");
    // Sin estilo fijo: lo pone el negocio en uso.
    expect(datos.brief.plantilla).toBe("");
  });

  it("el calendario va en orden, empieza en lunes y cubre las semanas del plan", () => {
    const { datos } = construirCampana({ ...base, producto: "agenda-pro", inicio: "2026-12-09" }, agenda); // miércoles
    const fechas = datos.calendario.map((e) => e.fecha);
    expect(fechas[0] && new Date(`${fechas[0]}T12:00:00Z`).getUTCDay()).not.toBe(0);
    expect([...fechas].sort()).toEqual(fechas);
    expect((fechas[0] ?? "") >= "2026-12-14").toBe(true);
    expect((fechas.at(-1) ?? "z") <= sumarDias("2026-12-14", 28)).toBe(true);
  });

  it("cada plataforma adapta el guion: Stories es más corto que Instagram Feed", () => {
    const g = (u: string) => construirCampana({ ...base, producto: "agenda-pro", plataformas: [u], calendarioId: "prueba-2" }, agenda).datos.conceptos.find((c) => c.seccion === "nuevo-video")!.guion.length;
    expect(g("instagram-stories")).toBeLessThan(g("instagram-feed"));
  });

  it("el plan de lanzamiento toca secciones de Geeper distintas de Nuevo video", () => {
    const { datos } = construirCampana({ ...base, producto: "agenda-pro" }, agenda);
    const secciones = new Set(datos.conceptos.map((c) => c.seccion));
    for (const s of ["nuevo-video", "avatares", "clips", "escenas-3d", "invitaciones"]) expect(secciones.has(s as never)).toBe(true);
    for (const s of secciones) expect(s in SECCIONES_PIEZA).toBe(true);
  });

  it("rechaza pedidos mal armados", () => {
    expect(() => construirCampana({ ...base, producto: "agenda-pro", plataformas: ["tiktok-infeed", "tiktok-infeed"] }, agenda)).toThrow();
    expect(() => construirCampana({ ...base, producto: "agenda-pro", plataformas: ["nada"] }, agenda)).toThrow();
    expect(() => construirCampana({ ...base, producto: "tienda", modo: "cliente", clienteId: "agenda-pro-cliente", negocio: "X" }, escrito)).toThrow();
    expect(() => construirCampana({ ...base, producto: "agenda-pro", modo: "cliente", clienteId: "agenda-pro-cliente" }, agenda)).toThrow();
    // El pedido y lo que dice el producto tienen que ser del mismo.
    expect(() => construirCampana({ ...base, producto: "tienda" }, agenda)).toThrow();
    expect(() => construirCampana({ ...base, producto: "Mal Nombre" }, agenda)).toThrow();
  });

  it("lo recomendado de cada caso es válido y viene listo", () => {
    for (const info of PRODUCTOS) {
      const r = recomendado(info, "propia");
      const { datos } = construirCampana({ ...base, producto: info.id, ...r, destino: r.destino || "https://example.com", confirmo: true }, info);
      expect(datos.brief.afirmaciones.every((a) => a.aprobada && a.prueba)).toBe(true);
      expect(datos.prueba.inicio <= datos.prueba.fin).toBe(true);
      for (const c of info.clientes) {
        const rc = recomendado(info, "cliente", c.id);
        expect(() => construirCampana({ ...base, producto: info.id, modo: "cliente", clienteId: c.id, negocio: "X", ...rc, destino: "https://example.com" }, info)).not.toThrow();
      }
    }
    expect(recomendado(escrito, "propia")).toMatchObject({ destino: "https://sol.example.com", plataformas: ["facebook-feed"] });
  });

  it("sin enlace o con un enlace roto no se crea", () => {
    expect(() => construirCampana({ ...base, producto: "agenda-pro", destino: "" }, agenda)).toThrow();
    expect(() => construirCampana({ ...base, producto: "agenda-pro", destino: "agenda.cr" }, agenda)).toThrow();
  });

  it("lunesDesde", () => {
    expect(lunesDesde("2026-12-14")).toBe("2026-12-14");
    expect(lunesDesde("2026-12-15")).toBe("2026-12-21");
  });
});
