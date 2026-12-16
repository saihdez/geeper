"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { guardarIdioma, type Idioma } from "@/i18n/idiomas";
import { Fila } from "./media-ajustes";

/** Cada idioma con su propio nombre: quien no lee el actual igual encuentra el suyo. */
const NOMBRES: Record<Idioma, string> = { es: "Español", en: "English" };

/** Configuración → General: el idioma de la interfaz. Se guarda en una cookie y el servidor vuelve a pintar la página. */
export function SelectorIdioma() {
  const t = useTranslations("configuracion.idioma");
  const actual = useLocale();
  const router = useRouter();
  const [cambiando, startTransition] = useTransition();

  function elegir(idioma: Idioma) {
    if (idioma === actual) return;
    guardarIdioma(idioma);
    startTransition(() => router.refresh());
  }

  return (
    <Fila titulo={t("titulo")} ayuda={actual === "es" ? t("ayuda") : `${t("ayuda")} ${t("aviso")}`}>
      <div role="radiogroup" aria-label={t("titulo")} aria-busy={cambiando} className="segmentado shrink-0">
        {(Object.keys(NOMBRES) as Idioma[]).map((v) => (
          <button key={v} type="button" role="radio" lang={v} aria-checked={actual === v} className="segmento" onClick={() => elegir(v)}>{NOMBRES[v]}</button>
        ))}
      </div>
    </Fila>
  );
}
