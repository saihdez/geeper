import type { Conector } from "./complementos";

const grupos = [
  ["documentos", /google (docs|drive|sheets|slides)|microsoft 365|notion|dropbox|onedrive|office|airtable/],
  ["comunicacion", /gmail|slack|calendar|zoom|ringex|outlook|teams|discord|telegram/],
  ["proyectos", /atlassian|jira|monday|trello|asana|linear|projects|clickup/],
  ["negocio", /apollo|mailchimp|clay|shopify|hubspot|crm|zoho desk|salesforce|tiktok/],
  ["finanzas", /airwallex|expensify|gusto|quickbooks|myob|paypal|ramp|square|stripe|zoho books/],
  ["creacion", /canva|figma|blender|wix|adobe|sculta/],
  ["desarrollo", /claude docs|vercel|github|gitlab|cloudflare|supabase|railway|emergent|nemotron|freellm|zapier|openai|codex|playwright/],
  ["otros", /.*/],
] as const;

const marcas: Record<string, string> = {
  "intuit-quickbooks": "QuickBooks", "intuit-mailchimp": "Mailchimp", "monday-com": "monday.com",
  "apollo-io": "Apollo.io", "google-calendar": "Google Calendar", "google-drive": "Google Drive",
  "zoho-crm": "Zoho CRM", "ringex-chat": "RingEX Chat", paypal: "PayPal", tiktok: "TikTok",
  myob: "MYOB", github: "GitHub", gmail: "Gmail",
};

export function agruparConectores(datos: Conector[], buscar: string) {
  const lista = datos.map(c => {
    const slug = c.nombre.replace(/^plugin:[^:]+:/, "");
    const titulo = marcas[slug] ?? slug.replace(/[-_]/g, " ").replace(/\b[a-z]/g, l => l.toUpperCase());
    const categoria = grupos.find(([, patron]) => patron.test(titulo.toLowerCase()))![0];
    return { ...c, titulo, categoria };
  }).filter(c => [c.nombre, c.de, c.titulo].join(" ").toLowerCase().includes(buscar.trim().toLowerCase()))
    .sort((a, b) => a.titulo.localeCompare(b.titulo));
  function seccion(activos: boolean) {
    const filas = lista.filter(c => (c.conectado === true) === activos);
    return { total: filas.length, grupos: grupos.map(([categoria]) => ({
      categoria, elementos: filas.filter(c => c.categoria === categoria),
    })).filter(g => g.elementos.length) };
  }
  return { activos: seccion(true), pendientes: seccion(false) };
}
