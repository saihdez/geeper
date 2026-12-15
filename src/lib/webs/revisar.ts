/** Lo que falta antes de publicar: una lista corta, en palabras simples. Puro. */
import { CATALOGO } from "./catalogo";
import { contactoDe } from "./contacto";
import type { Web } from "./esquema";

export interface Pendiente {
  texto: string;
  /** Sin esto la web no sirve. */
  importante: boolean;
  /** Sección donde se arregla, si es una. */
  seccion?: string;
}

export function pendientes(web: Web, extra: { relleno?: boolean } = {}): Pendiente[] {
  const out: Pendiente[] = [];
  if (!contactoDe(web.negocio)) out.push({ texto: "Falta cómo te escriben: agrega tu WhatsApp, correo o página.", importante: true });
  if (web.libre && extra.relleno) out.push({ texto: "Quedan textos o fotos de ejemplo («Escribe aquí…», «Tu precio»). Cámbialos en el diseñador antes de publicar.", importante: true });
  // Diseñada a mano: las secciones guiadas ya no son la página.
  for (const s of web.libre ? [] : web.secciones) {
    const nombre = CATALOGO[s.tipo].nombre;
    if ((s.tipo === "beneficios" || s.tipo === "preguntas") && !s.datos.items?.length) {
      out.push({ texto: `«${nombre}» no tiene puntos y no saldrá en la web.`, importante: false, seccion: s.id });
    } else if (s.borrador) {
      out.push({ texto: `Revisa los textos de «${nombre}»: son un punto de partida.`, importante: false, seccion: s.id });
    }
  }
  return out;
}
