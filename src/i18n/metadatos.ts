/**
 * El título de la pestaña de una sección, en el idioma de la interfaz: el mismo nombre que tiene en el
 * menú («destinos.<id>.titulo»). En un layout o una página: `export const generateMetadata = tituloDe("nuevo");`.
 */
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import type { IdDestino } from "@/lib/destinos";

export function tituloDe(id: IdDestino) {
  return async function generateMetadata(): Promise<Metadata> {
    const t = await getTranslations("destinos");
    return { title: t(`${id}.titulo`) };
  };
}
