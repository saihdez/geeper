/** Qué pasos de «Mis perfiles» están listos. Pura: sin disco ni red. */
import type { Memoria } from "./memoria";
import type { IdPreset, PerfilNegocio } from "./perfil";
import { tieneNombrePropio } from "./presets";

export const PASOS_NEGOCIO = [
  { id: "negocio", nombre: "Lo básico", para: "Nombre, tipo y, si tienes, tu página o WhatsApp." },
  { id: "imagen", nombre: "Tu imagen", para: "Logo, colores y letra de lo que crees." },
  { id: "voz", nombre: "Cómo hablas", para: "Para que los textos suenen a ti." },
  { id: "diferencia", nombre: "Lo que te hace diferente", para: "A quién ayudas y por qué elegirte." },
  { id: "crear", nombre: "A crear", para: "Un video, una campaña o mensajes, ya rellenos." },
] as const;
export type PasoNegocio = (typeof PASOS_NEGOCIO)[number]["id"];

/** Un perfil personal no compite con nadie: sin «Lo que te hace diferente». */
export const pasosDe = (preset: IdPreset) => PASOS_NEGOCIO.filter((p) => preset !== "personal" || p.id !== "diferencia");

export function avanceNegocio(p: PerfilNegocio, m: Memoria): Record<PasoNegocio, boolean> {
  // El enlace es opcional. Un perfil personal no tiene nada que completar: todo es a gusto.
  const personal = p.preset === "personal";
  const negocio = personal || tieneNombrePropio(p);
  return {
    negocio,
    imagen: personal || !!p.logo && !!p.colores?.principal,
    voz: personal || !!m.voz && m.voz.suena.length + m.voz.usa.length + m.voz.nunca.length > 0,
    diferencia: personal || !!m.diferencia?.aQuien && !!(m.diferencia.que || m.diferencia.hago),
    crear: negocio,
  };
}

/** El primer paso que falta; null si ya están todos. */
export function siguientePaso(a: Record<PasoNegocio, boolean>): PasoNegocio | null {
  return PASOS_NEGOCIO.find((x) => !a[x.id])?.id ?? null;
}

/** El paso de «Mis perfiles» que toca completar (sin contar «A crear»); null si no falta ninguno. */
export function pasoPendiente(nombre: string, a: Record<PasoNegocio, boolean>): { nombre: string; paso: string; href: string } | null {
  const sigue = PASOS_NEGOCIO.find((x) => x.id !== "crear" && !a[x.id]);
  return sigue ? { nombre, paso: sigue.nombre, href: `/negocios#paso-${sigue.id}` } : null;
}
