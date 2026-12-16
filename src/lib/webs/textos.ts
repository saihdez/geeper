/**
 * Textos de partida hechos sólo con los datos del negocio, sin IA. No inventan opiniones, cifras,
 * precios, premios ni promesas: invitan a escribir y dicen lo que la persona contó.
 */
import { CATALOGO } from "./catalogo";
import type { IdObjetivo, IdTipo, NegocioWeb, Seccion } from "./esquema";

const BOTON: Record<IdObjetivo, string> = { escriban: "Escríbenos", vender: "Hacer un pedido", mostrar: "Cotiza el tuyo", lanzamiento: "Quiero saber más", evento: "Quiero ir" };

const SOBRETITULO: Record<IdObjetivo, string> = { escriban: "", vender: "", mostrar: "Nuestro trabajo", lanzamiento: "Muy pronto", evento: "Te invitamos" };

export function textoBoton(objetivo: IdObjetivo, tieneWhatsapp: boolean): string {
  return objetivo === "escriban" && tieneWhatsapp ? "Escríbenos por WhatsApp" : BOTON[objetivo];
}

function datosDe(tipo: IdTipo, n: NegocioWeb, objetivo: IdObjetivo): Seccion["datos"] {
  const boton = textoBoton(objetivo, !!n.whatsapp);
  const canal = n.whatsapp ? "por WhatsApp" : n.correo ? "por correo" : "desde esta página";
  switch (tipo) {
    case "menu":
      return { boton };
    case "portada":
      return {
        sobretitulo: SOBRETITULO[objetivo] || n.ciudad || "",
        titulo: n.nombre,
        texto: n.descripcion || (n.ciudad ? `Estamos en ${n.ciudad}. Cuéntanos qué necesitas.` : "Cuéntanos qué necesitas."),
        boton,
      };
    case "beneficios":
      return {
        titulo: "Así de fácil",
        items: [
          { titulo: "Cuéntanos", texto: `Escríbenos ${canal} y dinos qué buscas.` },
          { titulo: "Te respondemos", texto: "Vemos contigo las opciones y los detalles." },
          { titulo: "Coordinamos", texto: n.ciudad ? `Nos ponemos de acuerdo para la entrega o la visita en ${n.ciudad}.` : "Nos ponemos de acuerdo en el día y la forma." },
        ],
      };
    case "preguntas":
      return {
        titulo: "Preguntas frecuentes",
        items: [
          { titulo: "¿Cómo me comunico con ustedes?", texto: `Escríbenos ${canal}.` },
          ...(n.direccion || n.ciudad ? [{ titulo: "¿Dónde están?", texto: `Estamos en ${[n.direccion, n.ciudad].filter(Boolean).join(", ")}.` }] : []),
        ],
      };
    case "llamado":
      return { titulo: "¿Hablamos?", texto: `Escríbenos ${canal} y cuéntanos qué necesitas.`, boton };
    case "pie":
      return { texto: n.descripcion?.slice(0, 200) ?? "" };
    case "objeto":
      return { titulo: "Míralo por todos lados", texto: "Baja para girarlo.", imagenes: [] };
  }
}

export function seccionNueva(tipo: IdTipo, n: NegocioWeb, objetivo: IdObjetivo): Seccion {
  // El menú y el pie no tienen nada que revisar: salen de los datos del negocio.
  return { id: tipo, tipo, variante: CATALOGO[tipo].variantes[0]!, datos: datosDe(tipo, n, objetivo), ...(CATALOGO[tipo].fija ? {} : { borrador: true }) };
}

export const seccionesIniciales = (n: NegocioWeb, objetivo: IdObjetivo): Seccion[] =>
  (["menu", "portada", "beneficios", "preguntas", "llamado", "pie"] as const).map((t) => seccionNueva(t, n, objetivo));
