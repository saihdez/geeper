/**
 * De qué perfiles salen las reglas de una campaña: el negocio de la campaña (o, si no tiene, el que está
 * ligado a su producto o el que se llama como su marca) y la empresa de la que es producto. Los clientes de
 * otro negocio no heredan nada: sus reglas son sólo suyas. Sólo servidor (lee el disco).
 */
import type { Brief } from "@/lib/anuncios/esquema";
import { reglasDe, SIN_REGLAS, type ReglasPerfil } from "@/lib/anuncios/reglas-perfil";
import { negociosConMarketing } from "@/lib/marketing/disco";
import { memoriaDe, negocioDeMarca } from "@/lib/memoria-disco";
import type { Negocio } from "@/lib/negocios";
import { leerNegocios } from "@/lib/perfil-disco";

/** El negocio de la campaña, sin adivinar más allá de lo que ya hace «Propónme ideas». */
export function negocioDeCampana(b: Pick<Brief, "negocioId" | "productoDimerso" | "marca">): Negocio | null {
  const { negocios } = leerNegocios();
  if (b.negocioId) return negocios.find((n) => n.id === b.negocioId) ?? null;
  if (b.productoDimerso) {
    const ligado = negociosConMarketing().find((x) => x.marketing.productoDimerso === b.productoDimerso);
    if (ligado) return ligado.negocio;
  }
  return negocioDeMarca(b.marca);
}

/** El negocio y, si es producto de otro, su empresa: en ese orden. */
export function perfilesDe(negocio: Negocio | null): Negocio[] {
  if (!negocio) return [];
  const empresa = negocio.empresa ? leerNegocios().negocios.find((n) => n.id === negocio.empresa) : undefined;
  return empresa ? [negocio, empresa] : [negocio];
}

export function reglasDeCampana(b: Pick<Brief, "negocioId" | "productoDimerso" | "marca">): ReglasPerfil {
  try {
    return reglasDe(perfilesDe(negocioDeCampana(b)).map((n) => ({ nombre: n.nombre, memoria: memoriaDe(n.id) })));
  } catch (e) {
    // Un perfil que no se puede leer no frena la revisión, pero se anota.
    console.error("[reglas de campaña]", e);
    return SIN_REGLAS;
  }
}
