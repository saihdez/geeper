/** Qué pasos de «Mi negocio» están listos. Pura: sin disco ni red. */
import type { Memoria } from "./memoria";
import type { PerfilNegocio } from "./perfil";
import { tieneNombrePropio } from "./presets";

export const PASOS_NEGOCIO = [
  { id: "negocio", nombre: "Tu negocio", para: "Cómo se llama, qué es y a dónde llevas a la gente." },
  { id: "imagen", nombre: "Tu imagen", para: "Logo, colores y letra de lo que crees." },
  { id: "voz", nombre: "Cómo hablas", para: "Para que los textos suenen a ti." },
  { id: "diferencia", nombre: "Lo que te hace diferente", para: "A quién ayudas y por qué elegirte." },
  { id: "crear", nombre: "A crear", para: "Un video, una campaña o mensajes, ya rellenos." },
] as const;
export type PasoNegocio = (typeof PASOS_NEGOCIO)[number]["id"];

export function avanceNegocio(p: PerfilNegocio, m: Memoria): Record<PasoNegocio, boolean> {
  const negocio = tieneNombrePropio(p) && p.enlace !== "-";
  return {
    negocio,
    imagen: !!p.logo && !!p.colores?.principal,
    voz: !!m.voz && m.voz.suena.length + m.voz.usa.length + m.voz.nunca.length > 0,
    diferencia: !!m.diferencia?.aQuien && !!(m.diferencia.que || m.diferencia.hago),
    crear: negocio,
  };
}

/** El primer paso que falta; null si ya están todos. */
export function siguientePaso(a: Record<PasoNegocio, boolean>): PasoNegocio | null {
  return PASOS_NEGOCIO.find((x) => !a[x.id])?.id ?? null;
}

/** El paso de «Mi negocio» que toca completar (sin contar «A crear»); null si no falta ninguno. */
export function pasoPendiente(nombre: string, a: Record<PasoNegocio, boolean>): { nombre: string; paso: string; href: string } | null {
  const sigue = PASOS_NEGOCIO.find((x) => x.id !== "crear" && !a[x.id]);
  return sigue ? { nombre, paso: sigue.nombre, href: `/negocios#paso-${sigue.id}` } : null;
}
