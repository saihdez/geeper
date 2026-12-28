/** Lo que falta antes de publicar: una lista corta, en palabras simples. Puro. */
import { CATALOGO } from "./catalogo";
import { claridadDe } from "./claridad";
import { contactoDe } from "./contacto";
import type { IdTipo, Web } from "./esquema";
import { RELLENO } from "./plantillas";

export interface Pendiente {
  /** En español, para registros y pruebas; la pantalla usa `clave` (y `tipo`) para decirlo en el idioma de la interfaz. */
  texto: string;
  clave: "contacto" | "relleno" | "sinPuntos" | "sinFotos" | "sinDireccion" | "revisar" | "portadaLarga" | "botonLargo" | "fraseHecha" | "cifra" | "adornos" | "sinBoton" | "sinPrecio" | "sinDudas";
  /** Lo que conviene cambiar, tal como está escrito. */
  frase?: string;
  /** El tipo de sección de la que habla, si es una. */
  tipo?: IdTipo;
  /** Sin esto la web no sirve. */
  importante: boolean;
  /** Sección donde se arregla, si es una. */
  seccion?: string;
}

export function pendientes(web: Web, extra: { relleno?: boolean; adornos?: boolean } = {}): Pendiente[] {
  const out: Pendiente[] = [];
  if (!contactoDe(web.negocio)) out.push({ texto: "Falta cómo te escriben: agrega tu WhatsApp, correo o página.", importante: true, clave: "contacto" });
  if (web.libre && extra.relleno) out.push({ texto: "Quedan textos o fotos de ejemplo («Escribe aquí…», «Tu precio»). Cámbialos en el diseñador antes de publicar.", importante: true, clave: "relleno" });
  if (web.libre && extra.adornos) out.push({ texto: "Tu diseño lleva emojis o signos repetidos («!!»).", importante: false, clave: "adornos" });
  // Diseñada a mano: las secciones guiadas ya no son la página.
  for (const s of web.libre ? [] : web.secciones) {
    const nombre = CATALOGO[s.tipo].nombre;
    if (s.tipo === "galeria" && !s.datos.items?.some((i) => i.imagen)) {
      out.push({ texto: "Sube tus fotos: sin ellas, esa parte no sale en la web.", importante: false, seccion: s.id, clave: "sinFotos" });
    } else if (s.tipo === "lugar" && !web.negocio.direccion?.trim() && !s.datos.items?.length) {
      out.push({ texto: "Escribe tu dirección o tu horario: sin eso, «Dónde estás» no sale en la web.", importante: false, seccion: s.id, clave: "sinDireccion" });
    } else if (CATALOGO[s.tipo].campos.includes("items") && !CATALOGO[s.tipo].sinPuntos && !s.datos.items?.length) {
      out.push({ texto: `«${nombre}» no tiene puntos y no saldrá en la web.`, importante: false, seccion: s.id, clave: "sinPuntos", tipo: s.tipo });
    } else if (RELLENO.test(JSON.stringify(s.datos))) {
      out.push({ texto: `Quedan textos de ejemplo en «${nombre}».`, importante: true, seccion: s.id, clave: "relleno" });
    } else if (s.borrador) {
      out.push({ texto: `Revisa los textos de «${nombre}»: son un punto de partida.`, importante: false, seccion: s.id, clave: "revisar", tipo: s.tipo });
    }
    const c = claridadDe(s);
    if (c?.clave === "portadaLarga") out.push({ texto: "La portada tiene mucho texto.", importante: false, seccion: s.id, ...c, tipo: s.tipo });
    else if (c) out.push({ texto: `En «${nombre}», ${{ botonLargo: "el botón es largo", fraseHecha: "hay una frase hecha", cifra: "hay una cifra que conviene confirmar" }[c.clave]}: «${c.frase}».`, importante: false, seccion: s.id, ...c, tipo: s.tipo });
  }
  if (!web.libre) out.push(...decidirse(web));
  return out;
}

/**
 * Lo que le falta a la página para que quien la visita se decida: el botón a la vista, cuánto cuesta y las dudas
 * respondidas. Criterios de Marketing Skills (Corey Haines, MIT), sólo los que se comprueban sin adivinar.
 */
function decidirse({ secciones, objetivo }: Web): Pendiente[] {
  const out: Pendiente[] = [];
  const portada = secciones.find((s) => s.tipo === "portada");
  const con = (tipo: IdTipo) => secciones.some((s) => s.tipo === tipo && s.datos.items?.length);
  if (portada && !portada.datos.boton) out.push({ texto: "La portada no tiene botón.", importante: false, seccion: portada.id, clave: "sinBoton" });
  if (objetivo === "vender" && !con("precios")) out.push({ texto: "No dice cuánto cuesta.", importante: false, clave: "sinPrecio" });
  if ((objetivo === "vender" || objetivo === "escriban") && !con("preguntas")) out.push({ texto: "Nadie responde las dudas de siempre.", importante: false, clave: "sinDudas" });
  return out;
}
