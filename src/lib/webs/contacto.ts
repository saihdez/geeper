/** Cómo escribirle al negocio. Los datos de contacto los pone el compilador, nunca la IA. Puro. */
import type { NegocioWeb } from "./esquema";

export interface Contacto {
  href: string;
  texto: string;
}

export function enlaceWeb(enlace: string | undefined): string | null {
  if (!enlace) return null;
  const t = enlace.trim();
  // «mitienda.com» sirve; «javascript:», «-» o texto suelto, no.
  const conEsquema = /^https?:\/\//i.test(t) ? t : /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(t) ? `https://${t}` : null;
  if (!conEsquema) return null;
  try {
    return new URL(conEsquema).href;
  } catch {
    return null;
  }
}

/** Sólo dígitos; menos de 8 no es un número. Ocho (Costa Rica) lleva su código de país. */
export function numeroWhatsapp(texto: string | undefined): string | null {
  const d = (texto ?? "").replace(/\D/g, "");
  if (d.length < 8 || d.length > 15) return null;
  return d.length === 8 ? `506${d}` : d;
}

export function contactos(n: NegocioWeb): Contacto[] {
  const out: Contacto[] = [];
  const wa = numeroWhatsapp(n.whatsapp);
  if (wa) out.push({ href: `https://wa.me/${wa}`, texto: "WhatsApp" });
  if (n.correo) out.push({ href: `mailto:${n.correo}`, texto: n.correo });
  const tel = (n.telefono ?? "").replace(/[^\d+]/g, "");
  if (tel.length >= 8) out.push({ href: `tel:${tel}`, texto: n.telefono! });
  const web = enlaceWeb(n.enlace);
  if (web) out.push({ href: web, texto: new URL(web).hostname.replace(/^www\./, "") });
  return out;
}

/** A dónde lleva el botón principal. */
export const contactoDe = (n: NegocioWeb): Contacto | null => contactos(n)[0] ?? null;
