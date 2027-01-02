/**
 * Respuestas listas para WhatsApp Business (la app gratis): se copian y se pegan en «Respuestas rápidas» y
 * «Mensaje de ausencia». Contesta la persona, no un robot, y sólo se dice lo que está guardado del negocio: sin
 * precio guardado, se ofrece averiguarlo. Van en español, como los mensajes a clientes. Puro.
 */
import type { Negocio } from "@/lib/negocios";
import type { MarketingNegocio } from "./esquema";

export const TIPOS_RESPUESTA = ["saludo", "ausencia", "precios", "producto", "ubicacion", "persona", "seguimiento", "opinion"] as const;
export interface RespuestaWhatsapp {
  tipo: (typeof TIPOS_RESPUESTA)[number];
  /** Con lo que se llama en WhatsApp Business. */
  atajo: string;
  texto: string;
  /** El producto del que habla. */
  de?: string;
}

/** WhatsApp Business guarda hasta 50 respuestas rápidas. */
const MAX_PRODUCTOS = 20;
const atajoDe = (nombre: string) => nombre.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 20);
const frase = (t: string) => (/[.!?…]$/.test(t) ? t : `${t}.`);

export function respuestasWhatsapp(negocio: Pick<Negocio, "nombre" | "enlace" | "ciudad">, m: Pick<MarketingNegocio, "catalogo">): RespuestaWhatsapp[] {
  const productos = m.catalogo.filter((p) => p.activo).slice(0, MAX_PRODUCTOS);
  const conPrecio = productos.filter((p) => p.precio);
  const pagina = /^(https?:\/\/)?[\w-]+(\.[\w-]+)+/i.test(negocio.enlace) && !/wa\.me|whatsapp/i.test(negocio.enlace) ? negocio.enlace : "";
  const atajos = new Set<string>(["hola", "ausente", "precios", "donde", "persona", "sigues", "opinion"]);
  const libre = (nombre: string) => {
    const base = atajoDe(nombre) || "producto";
    let atajo = base;
    for (let i = 2; atajos.has(atajo); i++) atajo = `${base}${i}`;
    atajos.add(atajo);
    return `/${atajo}`;
  };
  return [
    { tipo: "saludo", atajo: "/hola", texto: `¡Hola! Gracias por escribir a ${negocio.nombre}. ¿Qué necesitas y para cuándo? Así te respondo con lo justo.` },
    { tipo: "ausencia", atajo: "/ausente", texto: `¡Hola! Ahora mismo no podemos contestar. Déjanos qué necesitas y te respondemos en cuanto volvamos.${pagina ? ` Mientras tanto, puedes ver todo aquí: ${pagina}` : ""}` },
    { tipo: "precios", atajo: "/precios", texto: conPrecio.length
      ? `Estos son nuestros precios:\n${conPrecio.map((p) => `• ${p.nombre}: ${p.precio}`).join("\n")}\n¿Cuál te interesa?`
      : "El precio depende de lo que necesites. Cuéntame qué buscas y te lo confirmo enseguida." },
    ...productos.map((p): RespuestaWhatsapp => ({
      tipo: "producto", de: p.nombre, atajo: libre(p.nombre),
      texto: [`*${p.nombre}*${p.que ? `: ${frase(p.que)}` : ""}`, p.precio ? `Precio: ${p.precio}` : "", p.enlace, "¿Te cuento más o tienes alguna duda?"].filter(Boolean).join("\n"),
    })),
    ...(negocio.ciudad ? [{ tipo: "ubicacion", atajo: "/donde", texto: `Estamos en ${negocio.ciudad}. ¿Te mando la ubicación exacta?` } as const] : []),
    { tipo: "persona", atajo: "/persona", texto: "Eso prefiero confirmarlo antes de decirte algo que no es. Lo reviso y te respondo por aquí." },
    { tipo: "seguimiento", atajo: "/sigues", texto: "¡Hola! ¿Pudiste pensarlo? Si te quedó alguna duda, te la resuelvo. Y si ya no lo necesitas, no pasa nada: dime y no te escribo más." },
    { tipo: "opinion", atajo: "/opinion", texto: `¡Gracias por elegir ${negocio.nombre}! ¿Qué tal te fue? Con una frase y tu permiso para publicarla nos ayudas muchísimo.` },
  ];
}
