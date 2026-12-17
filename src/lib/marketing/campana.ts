/**
 * De un negocio (y, si se elige, uno de sus productos) a una campaña. Puro: lo usan el brief en el navegador,
 * el piloto y el plan del mes. Sólo rellena: lo que la persona ya escribió no se pisa, salvo el negocio, el
 * producto de Dimerso y la marca, que son lo que se está eligiendo.
 */
import type { Brief, DatosCampana } from "../anuncios/esquema";
import type { Negocio } from "../negocios";
import type { MarketingNegocio, Producto } from "./esquema";

const esUrl = (u: string) => {
  try {
    return /^https?:$/.test(new URL(u).protocol);
  } catch {
    return false;
  }
};

/** A dónde lleva la campaña: el enlace del producto, la web del negocio o su enlace, en ese orden. */
export function destinoDe(negocio: Pick<Negocio, "enlace">, m: MarketingNegocio, producto: Producto | null): string {
  for (const u of [producto?.enlace ?? "", m.web.url, negocio.enlace]) if (u && esUrl(u)) return u;
  return "";
}

/** Dónde publica el negocio: lo del plan o, si no hay, las redes de «Tu negocio». */
export function ubicacionesDe(negocio: Pick<Negocio, "redes">, m: MarketingNegocio): string[] {
  return m.plan.ubicaciones.length ? m.plan.ubicaciones : negocio.redes;
}

export function aplicarNegocio(datos: DatosCampana, negocio: Negocio, m: MarketingNegocio, productoId: string | null): DatosCampana {
  const producto = productoId ? (m.catalogo.find((p) => p.id === productoId) ?? null) : null;
  const b = datos.brief;
  const ya = new Set(b.afirmaciones.map((a) => a.texto.trim().toLowerCase()));
  const nuevas = (producto?.afirmaciones ?? [])
    .filter((a) => !ya.has(a.texto.trim().toLowerCase()))
    .map((a) => ({ id: `n-${a.id}`.slice(0, 40), texto: a.texto, prueba: a.fuente, aprobada: false, consulta: null }));
  const ubic = ubicacionesDe(negocio, m);
  const brief: Brief = {
    ...b,
    negocioId: negocio.id,
    productoNegocio: producto?.id ?? null,
    productoDimerso: m.productoDimerso,
    marca: negocio.nombre,
    producto: producto ? [producto.nombre, producto.que].filter(Boolean).join(": ").slice(0, 200) : b.producto,
    audiencia: b.audiencia || (producto?.paraQuien ?? ""),
    oferta: b.oferta || (producto?.precio ? `Precio: ${producto.precio}` : ""),
    destino: b.destino || destinoDe(negocio, m, producto),
    ubicaciones: ubic.length ? (ubic as Brief["ubicaciones"]) : b.ubicaciones,
    afirmaciones: [...b.afirmaciones, ...nuevas].slice(0, 40),
  };
  return { ...datos, brief };
}
