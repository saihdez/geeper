/**
 * Enlaces con marcas UTM para saber de qué campaña, red y video vino cada clic (y, con results/v1, cada venta
 * o reserva). `utm_campaign` es el id de la campaña y `utm_content` el de la idea: así el producto puede
 * devolver resultados por variante y «Comparar» se llena solo. Puro.
 *
 * Los enlaces de WhatsApp (wa.me, api.whatsapp.com) quedan igual: no leen las marcas.
 */
export interface MarcasUtm {
  red: string;
  campanaId: string;
  conceptoId?: string | null;
}

const SIN_MARCAS = /(^|\.)(wa\.me|whatsapp\.com)$/i;

export function conUtm(enlace: string, m: MarcasUtm): string {
  let u: URL;
  try {
    u = new URL(enlace);
  } catch {
    return enlace;
  }
  if (!/^https?:$/.test(u.protocol) || SIN_MARCAS.test(u.hostname)) return enlace;
  // Las que ya puso la persona mandan.
  const poner = (k: string, v: string) => {
    if (!u.searchParams.has(k)) u.searchParams.set(k, v);
  };
  poner("utm_source", m.red);
  poner("utm_medium", "social");
  poner("utm_campaign", m.campanaId);
  if (m.conceptoId) poner("utm_content", m.conceptoId);
  return u.toString();
}

/** Lee las marcas de un enlace (para cruzar resultados que traen la dirección completa). */
export function marcasDe(enlace: string): { campana: string | null; contenido: string | null; fuente: string | null } {
  try {
    const q = new URL(enlace).searchParams;
    return { campana: q.get("utm_campaign"), contenido: q.get("utm_content"), fuente: q.get("utm_source") };
  } catch {
    return { campana: null, contenido: null, fuente: null };
  }
}
