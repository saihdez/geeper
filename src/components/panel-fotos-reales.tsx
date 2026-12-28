"use client";
/** «Fotos reales»: cambia de una vez las escenas hechas con IA por fotos libres de lo que cuenta cada una. Sin tarjeta. */
import { useState } from "react";
import { useTranslations } from "next-intl";
import { useEtapaSimple } from "@/i18n/textos";
import { Aviso, Barra, postJson, useSondeo } from "./comun";

interface Datos {
  escenas: number;
  trabajo: { id: string; estado: string; etapa: string; progreso: number; error: string | null; hecho: { puestas: number; sin: number[] } | null } | null;
}

export function PanelFotosReales({ proyectoId, ocupado }: { proyectoId: string; ocupado: boolean }) {
  const t = useTranslations("mediosLibres.todo");
  const etapaSimple = useEtapaSimple();
  const enMarcha = (d: Datos | null) => d?.trabajo?.estado === "pendiente" || d?.trabajo?.estado === "corriendo";
  const { datos, recargar } = useSondeo<Datos>(`/api/proyectos/${proyectoId}/medios-libres`, (d) => (enMarcha(d) ? 2500 : 60_000), [`trabajos:${proyectoId}`, `proyecto:${proyectoId}`]);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!datos) return null;
  const { trabajo } = datos;

  async function empezar() {
    setEnviando(true);
    setError(null);
    try {
      await postJson(`/api/proyectos/${proyectoId}/medios-libres`, { todas: true });
      await recargar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section className="tarjeta space-y-3 p-4" aria-labelledby="titulo-fotos-reales">
      <div>
        <h3 id="titulo-fotos-reales" className="font-medium">{t("titulo")}</h3>
        <p className="text-sm text-tenue">{t("intro")}</p>
      </div>
      {enMarcha(datos) ? (
        <div className="space-y-2" role="status">
          <p className="text-sm">{etapaSimple(trabajo!.etapa, trabajo!.estado)}</p>
          <Barra valor={trabajo!.progreso} etiqueta={t("avance")} />
          <p className="text-xs text-tenue">{t("espera")}</p>
        </div>
      ) : (
        <>
          {trabajo?.hecho && <Aviso tipo="ok">{t("listo", { n: trabajo.hecho.puestas })}{trabajo.hecho.sin.length > 0 && ` ${t("sin", { n: trabajo.hecho.sin.length, lista: trabajo.hecho.sin.join(", ") })}`}</Aviso>}
          {trabajo?.error && <Aviso tipo="error">{trabajo.error}</Aviso>}
          {datos.escenas > 0
            ? <button type="button" className="boton boton-primario" disabled={ocupado || enviando} onClick={() => void empezar()}>{enviando ? t("empezando") : t("cambiar", { n: datos.escenas })}</button>
            : !trabajo?.hecho && <p className="text-sm">{t("ninguna")}</p>}
        </>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
    </section>
  );
}
