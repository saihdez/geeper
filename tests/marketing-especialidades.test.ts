import { describe, expect, it } from "vitest";
import { especialidades } from "@/lib/marketing/especialidades";
import { guiaDelPedido } from "@/lib/marketing/guias";

const casos: Record<keyof typeof especialidades, string> = {
  "ai-seo": "SEO para IA",
  "aso": "Optimiza mi ficha de Google Play",
  "attribution": "Atribución de ventas",
  "churn-prevention": "Reducir cancelaciones",
  "co-marketing": "Campaña conjunta",
  "cold-email": "Correo en frío",
  "community-marketing": "Crear una comunidad de marca",
  "competitor-profiling": "Perfil de competidor",
  "competitors": "Comparativa de productos",
  "conversion-tracking": "Medir conversiones",
  "directory-submissions": "Directorios de empresas",
  "events": "Promocionar un evento",
  "free-tools": "Calculadora gratuita",
  "image": "Imagen publicitaria",
  "influencer-marketing": "Campaña con influencers",
  "lead-magnets": "Lead magnet",
  "link-building": "Conseguir backlinks",
  "marketing-ideas": "Ideas de marketing",
  "marketing-loops": "Ciclo de crecimiento",
  "marketing-psychology": "Psicología del consumidor",
  "onboarding": "Onboarding de usuarios",
  "paywalls": "Muro de pago",
  "popups": "Pop-up de captación",
  "programmatic-seo": "SEO programático",
  "prospecting": "Prospección comercial",
  "public-relations": "Nota de prensa",
  "referrals": "Programa de referidos",
  "revops": "Proceso de ventas",
  "sales-enablement": "Presentación de ventas",
  "schema": "Datos estructurados",
  "signup": "Formulario de registro",
  "site-architecture": "Arquitectura web",
  "sms": "Mensaje de WhatsApp",
  "linkedin": "Mejora mi perfil de LinkedIn",
  "comentarios": "Responde estos comentarios",
  "reutilizar": "Reutiliza este video",
};

describe("selección de especialidades", () => {
  it.each(["Cambia el color del formulario de registro", "Revisa la atribución de esta foto", "Onboarding de empleados", "Traduce mi nota de prensa"])("omite tareas ajenas o de formato como «%s»", (pedido) => {
    expect(guiaDelPedido(pedido)).toBe("");
  });

  it.each(Object.keys(casos) as (keyof typeof casos)[])("elige %s y respeta el alcance del diseñador", (id) => {
    const pedido = casos[id];
    const e = especialidades[id];
    expect(guiaDelPedido(pedido)).toContain(e.guia);
    expect(guiaDelPedido(pedido, true).includes(e.guia)).toBe("web" in e);
    expect(guiaDelPedido("/otra " + pedido)).toBe("");
    expect(guiaDelPedido(pedido + " sin marketing")).toBe("");
  });

  it("da prioridad a la medición de conversiones sobre la edición de la página", () => {
    const guia = guiaDelPedido("Medir conversiones y atribución de ventas en mi landing");
    expect(guia).toContain(especialidades["conversion-tracking"].guia);
    expect(guia).toContain(especialidades.attribution.guia);
    expect(guia.length).toBeLessThan(550);
  });
});
