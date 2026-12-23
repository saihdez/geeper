"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useTextosCharla } from "@/i18n/shady";
import { segundosDesde } from "@/servicios/shady/tiempos";

/** Segundos que pasan desde que se monta (o desde `desde`, una fecha ISO), contados cada segundo. */
function useSegundos(desde?: string) {
  const [ahora, setAhora] = useState(() => Date.now());
  const [montado] = useState(() => new Date().toISOString());
  useEffect(() => {
    const reloj = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(reloj);
  }, []);
  return segundosDesde(desde ?? montado, ahora);
}

/** «45 s» o «3 min 20 s». */
function useDuracion() {
  const t = useTranslations("shady.tiempo");
  return useCallback((n: number) => (n < 60 ? t("segundos", { n }) : t("minutos", { m: Math.floor(n / 60), s: n % 60 })), [t]);
}

/** Lo que suele tardar, o que ya va pasado de eso. */
function useTextoEstimado() {
  const t = useTranslations("shady.tiempo");
  const duracion = useDuracion();
  return useCallback((lleva: number, estimado?: number) => {
    if (!estimado) return "";
    return lleva <= estimado * 1.2 ? t("suele", { t: duracion(estimado) }) : t("pasado", { t: duracion(estimado) });
  }, [t, duracion]);
}

/** Mientras espera la respuesta: cuenta los segundos y, si sabe, cuánto suele tardar ese modelo. */
export function EsperandoRespuesta({ local, estimado }: { local: boolean; estimado?: number }) {
  const t = useTranslations("shady.espera");
  const { espera } = useTextosCharla();
  const segundos = useSegundos();
  const textoEstimado = useTextoEstimado();
  // El lector de pantalla oye «Pensando…» una vez; los segundos sólo se ven.
  return (
    <p className="text-sm text-tenue" role="status">
      <span className="sr-only">{t("lector")}</span>
      <span aria-hidden="true" className="tabular-nums">{espera(segundos, local)}{textoEstimado(segundos, estimado)}</span>
    </p>
  );
}

/** Cuánto lleva trabajando un cambio y cuánto suele tardar. */
export function RelojTarea({ inicio, estimado }: { inicio?: string; estimado?: number }) {
  const t = useTranslations("shady.tiempo");
  const lleva = useSegundos(inicio);
  const duracion = useDuracion();
  const textoEstimado = useTextoEstimado();
  return <span className="text-xs tabular-nums text-tenue" aria-hidden="true">{t("lleva", { t: duracion(lleva) })}{textoEstimado(lleva, estimado)}</span>;
}
