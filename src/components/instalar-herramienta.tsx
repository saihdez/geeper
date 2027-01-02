"use client";
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import { useEffect, useRef, useState } from "react";
import type { Traductor } from "@/i18n/ajustes";
import { Aviso, postJson, useSondeo } from "./comun";

interface Estado { version: string | null; fase: string; progreso: number; detalle: string }

/** Lo que se dice cuando ya está instalada: sin «recarga la página» (quien no sabe no lo entiende). */
export function textoLista(version: string, seRevisaSola: boolean, t: Traductor<"ajustes.instalarHerramienta">): string {
  return seRevisaSola ? t("listaSola", { version }) : t("listaRevisar", { version });
}

/**
 * Botón «Instalar con un clic» de una herramienta opcional (app Craft), con su avance. `api` responde
 * GET con el estado y POST para empezar (p. ej. /api/sistema/vectorcraft). `alTerminar` se llama una vez
 * cuando la instalación pedida aquí queda lista (Sistema vuelve a revisar y el chequeo se pone verde solo).
 */
export function InstalarHerramienta({ api, paraQue, alTerminar }: { api: string; paraQue: string; alTerminar?: () => void }) {
  const t = useTranslations("ajustes.instalarHerramienta");
  const fr = useFraseServidor();
  const [activo, setActivo] = useState(false);
  const { datos: e, recargar } = useSondeo<Estado>(api, activo ? 1000 : 60_000);
  const [error, setError] = useState<string | null>(null);
  const trabajando = !!e && ["descargando", "verificando", "descomprimiendo"].includes(e.fase);
  const avisado = useRef(false);
  const lista = !!e?.version;
  useEffect(() => {
    if (activo && lista && !avisado.current) {
      avisado.current = true;
      alTerminar?.();
    }
  }, [activo, lista, alTerminar]);

  async function instalar() {
    setError(null);
    setActivo(true);
    try {
      await postJson(api, {});
      await recargar();
    } catch (x) {
      setError(x instanceof Error ? x.message : String(x));
    }
  }

  if (!e) return null;
  if (e.version) return <p className="mt-2 text-xs text-emerald-300" role="status">{textoLista(e.version, !!alTerminar, t)}</p>;
  return (
    <div className="mt-2 space-y-2">
      <p className="text-xs text-tenue">{paraQue}</p>
      <button type="button" className="boton boton-primario" disabled={trabajando} onClick={() => void instalar()}>
        {trabajando ? t("instalando") : t("instalar")}
      </button>
      {trabajando && (
        <div className="space-y-1">
          <div className="h-2 w-64 max-w-full overflow-hidden rounded bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(e.progreso * 100)}>
            <div className="h-full bg-sky-400" style={{ width: `${Math.round(e.progreso * 100)}%` }} />
          </div>
          <p className="text-xs text-tenue" aria-live="polite">{fr(e.detalle)}</p>
        </div>
      )}
      {e.fase === "error" && <Aviso tipo="error">{t("noSePudo", { detalle: fr(e.detalle, true) })}</Aviso>}
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}
