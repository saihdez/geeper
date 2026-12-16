import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { fijarIdiomaFormato } from "@/lib/formato";
import { ES_WEB } from "@/lib/web";
import base from "./mensajes-es";
import { conBase, esIdioma, COOKIE_IDIOMA, IDIOMA_BASE, type Idioma } from "./idiomas";

const MENSAJES: Record<Idioma, () => Promise<{ default: object }>> = {
  es: () => import("./mensajes-es"),
  en: () => import("./mensajes-en"),
};

export default getRequestConfig(async () => {
  // La web es un sitio estático (docs/WEB.md): no hay servidor que lea la cookie, así que va en español.
  const guardado = ES_WEB ? undefined : (await cookies()).get(COOKIE_IDIOMA)?.value;
  const locale: Idioma = esIdioma(guardado) ? guardado : IDIOMA_BASE;
  fijarIdiomaFormato(locale);
  const propios = (await MENSAJES[locale]()).default;
  return {
    locale,
    messages: locale === IDIOMA_BASE ? base : conBase(base, propios as typeof base),
    // La hora de esta computadora: Geeper corre en ella.
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
});
