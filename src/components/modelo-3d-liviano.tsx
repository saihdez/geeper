"use client";
/** «Versión liviana»: pedir el mismo modelo con pocas caras y ver cómo va (src/servicios/liviano3d.ts). */
import { useTranslations } from "next-intl";
import { useState } from "react";
import { CARAS_LIVIANO, NIVELES_LIVIANO, type NivelLiviano } from "@/lib/foto3d-catalogo";
import { Barra } from "./comun";
import { cancelarEstudio, pedirEstudio, type TrabajoEstudio } from "./estudio-comun";

export function VersionLiviana({ modelo, caras, trabajo, recargar }: { modelo: string; caras: number | null; trabajo?: TrabajoEstudio; recargar: () => Promise<unknown> }) {
  const t = useTranslations("media.modelos3d.liviano");
  const [nivel, setNivel] = useState<NivelLiviano>("medio");
  const [enviando, setEnviando] = useState(false);
  const [fallo, setFallo] = useState<string | null>(null);
  // Sólo se ofrecen las que de verdad quitan caras.
  const niveles = NIVELES_LIVIANO.filter((n) => caras === null || CARAS_LIVIANO[n].caras < caras);
  const enCurso = trabajo?.estado === "pendiente" || trabajo?.estado === "corriendo";
  const elegido = niveles.includes(nivel) ? nivel : niveles[0];

  async function hacer(que: () => Promise<unknown>) {
    setEnviando(true);
    setFallo(null);
    try {
      await que();
      await recargar();
    } catch (e) {
      setFallo((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="space-y-2 border-t border-white/[.06] pt-3">
      <h3 className="text-sm font-medium">{t("titulo")}</h3>
      <p className="text-xs text-tenue">{elegido ? t("explica") : t("yaEsLiviano")}</p>
      {enCurso && trabajo ? (
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-xs">
            <p className="text-sky-200" role="status"><span key={trabajo.etapa} className="enfoca">{trabajo.estado === "pendiente" ? t("enFila") : trabajo.etapa}</span></p>
            <button type="button" className="text-tenue hover:text-red-200" disabled={enviando} onClick={() => void hacer(() => cancelarEstudio(trabajo.id))}>{t("cancelar")}</button>
          </div>
          <Barra valor={trabajo.progreso} etiqueta={t("titulo")} />
        </div>
      ) : elegido && (
        <div className="flex flex-wrap items-center gap-2">
          <select className="campo !w-auto max-w-full" aria-label={t("cuanto")} value={elegido} onChange={(e) => setNivel(e.target.value as NivelLiviano)}>
            {niveles.map((n) => <option key={n} value={n}>{t(`niveles.${n}`, { caras: CARAS_LIVIANO[n].caras })}</option>)}
          </select>
          <button type="button" className="boton" disabled={enviando} onClick={() => void hacer(() => pedirEstudio({ herramienta: "liviano", modelo, nivel: elegido }))}>{t("crear")}</button>
        </div>
      )}
      {trabajo?.estado === "fallido" && <p className="text-xs text-amber-300">{t("fallo", { error: trabajo.error ?? "" })}</p>}
      {trabajo?.estado === "interrumpido" && <p className="text-xs text-amber-300">{t("seCorto")}</p>}
      {fallo && <p className="text-xs text-amber-300" role="alert">{fallo}</p>}
    </div>
  );
}
