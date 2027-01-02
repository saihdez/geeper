/** Cómo escribirle al negocio. Los datos de contacto los pone el compilador, nunca la IA. Puro. */
import { PAISES } from "../clientes";
import { ZONAS, zonaLocal } from "../invitaciones/zonas";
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

/**
 * El país del equipo («cr»), por su hora y, si no dice, por su idioma. Windows pone la hora de Guatemala en toda
 * Centroamérica: ésa no cuenta.
 */
export function paisDelEquipo(zona = zonaLocal(), idioma = Intl.DateTimeFormat().resolvedOptions().locale): string | undefined {
  const porHora = zona === "America/Guatemala" ? undefined : ZONAS.find((z) => z.zona === zona)?.pais;
  return (porHora ?? /-([A-Z]{2})\b/.exec(idioma)?.[1])?.toLowerCase();
}

/**
 * Sólo dígitos, con el código del país; menos de 8 no es un número. Uno escrito con «+» ya lo trae. Uno local toma el
 * del país del equipo; si no se sabe, ocho cifras son de Costa Rica, como siempre fue.
 */
export function numeroWhatsapp(texto: string | undefined, pais = paisDelEquipo()): string | null {
  const t = (texto ?? "").trim();
  const d = t.replace(/\D/g, "");
  if (d.length < 8 || d.length > 15) return null;
  const [prefijo, largo] = PAISES[pais ?? ""] ?? [];
  if (!t.startsWith("+") && !/wa\.me|whatsapp/i.test(t) && prefijo && d.length === largo) return prefijo + d;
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
