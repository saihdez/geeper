/** Catálogo cerrado. El cliente solo elige identificadores, nunca aporta comandos ni direcciones. */
export const packs = {
  video: ["video", "image", "social", "content-strategy", "copywriting", "copy-editing"],
  anuncios: ["ads", "ad-creative", "marketing-psychology", "offers", "pricing", "ab-testing", "analytics", "attribution", "conversion-tracking"],
  web: ["seo-audit", "ai-seo", "schema", "site-architecture", "programmatic-seo", "cro", "signup", "popups", "link-building", "directory-submissions"],
  marca: ["product-marketing", "marketing-plan", "marketing-council", "marketing-ideas", "customer-research", "competitor-profiling", "competitors", "reverse-engineer-marketing"],
  lanzamiento: ["launch", "aso", "events", "public-relations", "co-marketing", "influencer-marketing", "community-marketing"],
  crecimiento: ["onboarding", "paywalls", "churn-prevention", "referrals", "marketing-loops", "free-tools", "lead-magnets"],
  ventas: ["sales-enablement", "prospecting", "revops", "emails", "cold-email", "sms"],
  desarrollo: ["review", "diagnosis", "test-plan", "accessibility", "docs-openai", "docs-cloudflare", "docs-microsoft"],
} as const;
export type Pack = keyof typeof packs;
export type ElementoPack = (typeof packs)[Pack][number];
export const gruposPack = Object.keys(packs) as Pack[];
export const elementosPack = Object.values(packs).flat();

export const conectoresPack = {
  "docs-openai": "https://developers.openai.com/mcp",
  "docs-cloudflare": "https://docs.mcp.cloudflare.com/mcp",
  "docs-microsoft": "https://learn.microsoft.com/api/mcp",
};
export const esConector = (id: ElementoPack): id is keyof typeof conectoresPack => Object.hasOwn(conectoresPack, id);
export const comandoPack = (id: ElementoPack) => `g-${id}`;
export interface EstadoPacks { instalados: ElementoPack[] }
