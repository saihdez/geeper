import { describe, expect, it } from "vitest";
import { sonidoLibre } from "@/lib/audio-libre";
import { MUSICA_INVITACION, TIPOS_INFO } from "@/lib/invitaciones/catalogo";
import { UBICACIONES } from "@/lib/anuncios/catalogo";
import { ANIMOS } from "@/lib/animos-musica";
import { Formato } from "@/lib/esquema";
import { EstiloGeneracion } from "@/lib/estilos-generacion";
import { TIPOS } from "@/lib/invitaciones/esquema";
import { calendario } from "@/lib/paquetes/calendarios";
import { PLANTILLAS_INICIALES } from "@/lib/plantillas";
import { IDS_PRESET, PerfilNegocio, perfilGenerico, usoDe } from "@/lib/perfil";
import { ESTILO_INICIAL, ESTILO_NEGOCIO, LISTA_PRESETS, minijuegos, PRESETS, SECCIONES_PRESET, valoresPara } from "@/lib/presets";

const ubicaciones = new Set(UBICACIONES.map((u) => u.id));
const estilos = new Set([...PLANTILLAS_INICIALES.map((p) => p.slug), ESTILO_NEGOCIO]);
const perfilDe = (preset: (typeof IDS_PRESET)[number]) => PerfilNegocio.parse({ nombre: "Café Luna", preset, enlace: "https://cafeluna.example" });

describe("presets × secciones", () => {
  it("hay un preset por cada id y todos tienen datos válidos", () => {
    expect(LISTA_PRESETS.map((p) => p.id)).toEqual([...IDS_PRESET]);
    for (const p of LISTA_PRESETS) {
      expect(p.plataformas.length, p.id).toBeGreaterThan(0);
      for (const u of p.plataformas) expect(ubicaciones.has(u), `${p.id}: ${u}`).toBe(true);
      expect(calendario(p.calendario), `${p.id}: calendario`).toBeDefined();
      expect(Formato.safeParse(p.forma).success).toBe(true);
      expect(EstiloGeneracion.safeParse(p.estiloGeneracion).success).toBe(true);
      expect(ANIMOS[p.animoMusica], `${p.id}: ánimo`).toBeDefined();
      expect(TIPOS).toContain(p.invitacion);
      expect(p.color).toMatch(/^#[0-9a-f]{6}$/i);
      expect(p.temas.length, `${p.id}: temas`).toBeGreaterThanOrEqual(6);
      expect(p.temas.join(" ")).not.toMatch(/\d+\s?%|\d+\s?(clientes|ventas)/i);
    }
  });

  it("cada sección da valores válidos para cada preset, sin estilos personales", () => {
    for (const id of IDS_PRESET) {
      const perfil = perfilDe(id);
      for (const seccion of SECCIONES_PRESET) {
        const v = valoresPara(perfil, seccion);
        expect(v, `${id}/${seccion}`).toBeTruthy();
        expect(JSON.stringify(v)).not.toContain("gta-vi");
      }
      const nuevo = valoresPara(perfil, "nuevo-video");
      expect(Formato.safeParse(nuevo.forma).success).toBe(true);
      expect(estilos.has(nuevo.estilo)).toBe(true);
      expect(estilos.has(valoresPara(perfil, "clips").estilo)).toBe(true);
      const an = valoresPara(perfil, "anuncios");
      expect(an.plataformas.every((u) => ubicaciones.has(u))).toBe(true);
      expect(calendario(an.calendario)).toBeDefined();
      expect(an.marca).toBe("Café Luna");
      expect(an.destino).toBe("https://cafeluna.example");
    }
  });

  it("lo que la persona eligió gana sobre el preset", () => {
    const p = PerfilNegocio.parse({ nombre: "X", preset: "tienda", enlace: "wa.me/506", redes: ["linkedin-video"], voz: "em_alex", colores: { principal: "#112233" } });
    expect(valoresPara(p, "anuncios").plataformas).toEqual(["linkedin-video"]);
    expect(valoresPara(p, "avatares").voz).toBe("em_alex");
    expect(valoresPara(p, "estilo").color).toBe("#112233");
    expect(PRESETS.tienda.plataformas).not.toEqual(["linkedin-video"]);
  });

  it("«Saltar por ahora» no inventa nombre ni enlace", () => {
    const g = perfilGenerico();
    expect(g.preset).toBe("personal");
    expect(valoresPara(g, "nuevo-video").estilo).toBe(ESTILO_INICIAL);
    for (const x of [g, { ...g, nombre: "Mi negocio" }]) expect(valoresPara(x, "estilo")).toMatchObject({ nombre: "", cta: "" });
    expect(valoresPara(g, "anuncios").marca).toBe("");
    expect(valoresPara(g, "invitaciones").whatsapp).toBe("");
    expect(valoresPara(g, "anuncios").destino).toBe("");
  });

  it("cada tipo es de un negocio, de una persona o de un grupo", () => {
    expect(IDS_PRESET.filter((p) => usoDe(p) === "persona")).toEqual(["creador", "personal"]);
    expect(IDS_PRESET.filter((p) => usoDe(p) === "grupo")).toEqual(["organizacion"]);
  });

  it("nada viene atado a un país ni a una empresa", () => {
    expect(JSON.stringify(LISTA_PRESETS)).not.toMatch(/Costa ?Rica|Dimerso/i);
  });

  it("un perfil guardado sin campos nuevos sigue cargando (valores por defecto)", () => {
    const p = PerfilNegocio.parse({ nombre: "A", enlace: "x" });
    expect(p.modo).toBe("simple");
    expect(p.redes).toEqual([]);
    expect(p.preset).toBe("generico");
  });
});

describe("ejemplos del negocio", () => {
  it("cada preset trae tres presentadores distintos", () => {
    for (const p of LISTA_PRESETS) expect(new Set(p.avatares).size).toBe(3);
  });

  it("hay tres minijuegos con el nombre del negocio, o sin él si no lo hay", () => {
    const con = minijuegos("La Esquina");
    expect(con).toHaveLength(3);
    expect(con.every((x) => x.includes("La Esquina"))).toBe(true);
    expect(minijuegos("Mi negocio")[0]).toContain("Trivia de mi negocio");
    expect(minijuegos("Personal", "persona").join(" ")).not.toMatch(/negocio|producto|descuento/);
  });
});

describe("música de las invitaciones", () => {
  it("cada tipo de evento trae una canción libre que existe y está en la lista", () => {
    const ofrecidas = new Set(MUSICA_INVITACION.map((m) => m.id));
    for (const m of MUSICA_INVITACION) expect(sonidoLibre(m.id)?.tipo).toBe("musica");
    for (const t of Object.values(TIPOS_INFO)) expect(ofrecidas.has(t.musica)).toBe(true);
  });
});
