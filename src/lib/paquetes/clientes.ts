/**
 * Plantillas para los clientes de un producto: el negocio que lo usa y quiere sus propios videos para sus
 * propios clientes. Hablan en nombre del negocio (`{negocio}`), no del producto. Salen del repo: las que
 * trae escritas en `geeper-producto.json` o una a partir de sus funciones. Las afirmaciones nacen sin
 * aprobar: el negocio confirma que son ciertas para él.
 */
import type { BOTONES_CTA } from "../anuncios/catalogo";
import type { FichaRepo, IdProducto } from "../productos";
import type { Tema } from "./catalogo";

export interface PlantillaCliente {
  id: string;
  producto: IdProducto;
  nombre: string;
  que: string;
  /** A quién le habla el negocio. */
  audiencia: string;
  botonCta: (typeof BOTONES_CTA)[number];
  etiquetas: string[];
  temas: Tema[];
  recomendadas: string[];
  calendario: string;
}

/** La prueba de lo que dice un negocio es el propio negocio: él confirma cada frase antes de publicar. */
export const FUENTE_CLIENTE = "Lo confirma el dueño del negocio: es lo que el negocio ofrece hoy";

export const MARCADOR_NEGOCIO = "{negocio}";

const sinPunto = (s: string) => s.replace(/[.!]+$/, "");
const minuscula = (s: string) => (/^\p{Lu}\p{Ll}/u.test(s) ? s[0]!.toLowerCase() + s.slice(1) : s);

/** Las plantillas de cliente de un producto: las escritas en su repo o una hecha con sus funciones. */
export function clientesDeProducto(f: FichaRepo): PlantillaCliente[] {
  if (f.escrito?.clientes?.length) return f.escrito.clientes.map((c) => ({ ...c, producto: f.id }));
  const funciones = f.funciones.length ? f.funciones.slice(0, 3) : [f.que || `lo que ofrece ${f.nombre}`];
  const temas: Tema[] = funciones.map((fn, i) => {
    const id = `cf${i + 1}`;
    const cosa = minuscula(sinPunto(fn));
    return {
      id, nombre: fn.length > 50 ? `${fn.slice(0, 49).replace(/\s+\S*$/, "")}…` : sinPunto(fn), marco: i % 2 ? "fab" : "pas",
      gancho: i === 0 ? "¿Ya sabes lo nuevo de {negocio}?" : `En {negocio} esto ya es más fácil.`,
      dolor: "Lo que antes costaba tiempo ahora es más simple para ti.",
      promesa: `En {negocio}: ${cosa}.`,
      prueba: "Pregúntanos y te mostramos cómo funciona.",
      cta: "Escríbenos en el enlace",
      hipotesis: "Contar un beneficio concreto del negocio funciona mejor que hablar de la herramienta.",
      afirmaciones: [{ id: `af-${id}`, texto: `En {negocio}: ${cosa}` }],
    };
  });
  return [{
    id: `${f.id}-cliente`.slice(0, 40),
    producto: f.id,
    nombre: `Un negocio que usa ${f.nombre}`,
    que: `Un negocio que atiende a sus clientes con ${f.nombre}.`,
    audiencia: "Las personas de la zona que podrían ser clientes del negocio.",
    botonCta: "Contactar",
    etiquetas: f.etiquetas.slice(1, 4),
    temas,
    recomendadas: ["instagram-reels", "facebook-reels", "tiktok-infeed"],
    calendario: "constancia-8",
  }];
}
