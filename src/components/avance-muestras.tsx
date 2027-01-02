"use client";
import { useTranslations } from "next-intl";
import { Barra } from "./comun";
import { useMuestrasEstudio } from "./use-muestras-estudio";

/** El avance de las muestras en marcha: qué está haciendo y cuánto lleva. */
export function LineaMuestras({ m }: { m: Pick<ReturnType<typeof useMuestrasEstudio>, "creando" | "etapa" | "progreso"> }) {
  const t = useTranslations("voces.vocesEstudio");
  if (!m.creando) return null;
  return (
    <div className="space-y-1.5 text-xs">
      <div className="flex justify-between gap-3">
        <p role="status" className="min-w-0"><span key={m.etapa} className="enfoca">{m.etapa || t("creandoMuestras")}</span></p>
        <span className="shrink-0 tabular-nums text-tenue">{Math.round(m.progreso * 100)} %</span>
      </div>
      <Barra valor={m.progreso} etiqueta={t("creandoMuestras")} />
      <p className="text-tenue">{t("sigueSolo")}</p>
    </div>
  );
}

/** Lo mismo fuera de la lista de voces: se sigue viendo con la lista cerrada. */
export function AvanceMuestras({ alTerminar }: { alTerminar: () => void }) {
  const t = useTranslations("voces.vocesEstudio");
  const m = useMuestrasEstudio({}, alTerminar);
  if (m.error) return <p role="alert" className="text-xs text-naranja">{m.error}</p>;
  if (!m.creando) return null;
  return (
    <div className="space-y-1.5 rounded-[10px] border border-borde p-3">
      <p className="text-sm font-medium">{t("creandoMuestras")}</p>
      <LineaMuestras m={m} />
    </div>
  );
}
