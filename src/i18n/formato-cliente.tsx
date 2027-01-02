"use client";
import { useLocale } from "next-intl";
import { fijarIdiomaFormato } from "@/lib/formato";

/**
 * Deja las fechas y los números (src/lib/formato.ts) en el idioma de la interfaz, en el navegador. Va antes
 * que la interfaz en el layout: React pinta en orden, así que lo de después ya sale en el idioma correcto.
 */
export function IdiomaFormato() {
  fijarIdiomaFormato(useLocale());
  return null;
}
