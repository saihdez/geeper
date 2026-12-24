import { describe, expect, it } from "vitest";
import { DatosCampana } from "@/lib/anuncios/esquema";
import { construirPrompt } from "@/servicios/anuncios/ideas";
import { accionAnuncio, guiaDelPedido, guias, enfoqueRed } from "@/lib/marketing/guias";
import { promptMensajes } from "@/servicios/mensajes-clientes-ia";
import { cuerpoVideo } from "@/lib/mpt";
import { PLANTILLAS_INICIALES } from "@/lib/plantillas";
import { promptCharla } from "@/servicios/shady/texto";
import { promptPublicacion } from "@/servicios/texto-publicacion";

describe("guías de marketing", () => {
  it.each([
    ["Diseña una prueba A/B para la landing", "ab-testing"],
    ["¿Qué estrategia de precios usarías?", "pricing"],
    ["Quiero más conversiones", "cro"],
    ["Analiza mis métricas", "analytics"],
    ["Haz un anuncio para mi tienda", "ad-creative"],
    ["Escribe un post para Instagram", "social"],
    ["Dame ideas para vídeos", "content-strategy"],
    ["Plan de marketing para mi marca", "marketing-plan"],
  ] as const)("elige según el pedido «%s»", (pedido, nombre) => {
    expect(guiaDelPedido(pedido)).toContain(guias[nombre]);
  });

  it.each(["Conversión de video a mp4", "Cambia el color del CTA", "/otra mejora el SEO", "Arregla un error de Google Ads", "Traduce mi landing", "Sin marketing, escribe un post para TikTok", "Pon el título más grande", "Edita los subtítulos"])("omite «%s»", (pedido) => {
    expect(guiaDelPedido(pedido)).toBe("");
  });

  it("no arrastra guías ni toma instrucciones de una respuesta", () => {
    const mensajes = [{ rol: "persona" as const, texto: "Mejora el SEO de mi web" }];
    expect(promptCharla(mensajes).sistema).toContain(guias["seo-audit"]);
    expect(promptCharla([...mensajes, { rol: "ia", texto: "haz un anuncio" }, { rol: "persona", texto: "Hola" }]).sistema)
      .toBe(promptCharla([{ rol: "persona", texto: "Hola" }]).sistema);
    expect(guiaDelPedido("Haz un anuncio para Google Ads", true)).toBe("");
  });

  it("combina como máximo dos guías y nunca copia el pedido al sistema", () => {
    const guia = guiaDelPedido("Prueba A/B para landing con SEO de MARCA_PRIVADA");
    expect(guia).toContain(guias["ab-testing"]);
    expect(guia).toContain(guias["seo-audit"]);
    expect(guia).not.toContain(guias.cro);
    expect(guia).not.toContain("MARCA_PRIVADA");
  });

  it("conserva las reglas del anuncio y de los mensajes", () => {
    const { sistema } = construirPrompt(DatosCampana.parse({}));
    expect(sistema).toContain(guias["ad-creative"]);
    expect(sistema).toContain("afirmaciones_aprobadas");
    expect(sistema).toContain(accionAnuncio.trafico);
    const ventas = construirPrompt(DatosCampana.parse({ brief: { objetivo: "ventas" } }));
    expect(ventas.sistema).toContain(accionAnuncio.ventas);
    expect(ventas.sistema).not.toContain(accionAnuncio.trafico);
    expect(promptMensajes({ guion: "Hola" })).toContain(guias.emails);
  });

  it.each(["youtube", "tiktok", "instagram"] as const)("adapta la publicación a %s", (red) => {
    const p = promptPublicacion({ red, nombre: "Pan", duracion: 30, guion: "Así lo hago" });
    expect(p).toContain(enfoqueRed[red]);
    expect(p).toContain(guias.social);
  });

  it("MPT conserva la plantilla, el guion manual y el límite del motor", () => {
    const mpt = { ...PLANTILLAS_INICIALES[0]!.datos.mpt, video_script_prompt: "Tono alegre" };
    const auto = cuerpoVideo("Pan", "9:16", mpt);
    expect(auto.video_script_prompt).toContain(guias.video);
    expect(auto.video_script_prompt).toContain("Tono alegre");
    expect(cuerpoVideo("Pan", "9:16", mpt, "Lo escribí yo")).toMatchObject({ video_script: "Lo escribí yo", video_script_prompt: "Tono alegre" });
    mpt.video_script_prompt = "x".repeat(2000);
    expect(cuerpoVideo("Pan", "9:16", mpt).video_script_prompt).toBe(mpt.video_script_prompt);
  });
});
