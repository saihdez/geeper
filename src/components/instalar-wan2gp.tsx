"use client";
import { useTranslations } from "next-intl";
import { useFraseServidor } from "@/i18n/textos";
import { useEffect, useRef, useState } from "react";
import { Aviso, postJson, useSondeo } from "./comun";

interface Paso { id: string; nombre: string; estado: "pendiente" | "trabajando" | "listo" | "error" }
interface Estado { disponible: boolean; falta: string | null; corriendo: boolean; desactualizado?: boolean; pasos: Paso[]; error: string | null; registro: string[]; inicio: string | null }

const MARCA: Record<Paso["estado"], string> = { pendiente: "○", trabajando: "…", listo: "✓", error: "✗" };
const COLOR: Record<Paso["estado"], string> = { pendiente: "text-tenue", trabajando: "text-sky-300", listo: "text-emerald-300", error: "text-red-300" };

/** Instalar Wan2GP (para «Animar esta escena») con un clic, con sus pasos y el registro por si algo falla. */
export function InstalarWan2gp({ alTerminar }: { alTerminar?: () => void }) {
  const t = useTranslations("ajustes.instalarWan2gp");
  const fr = useFraseServidor();
  const [activo, setActivo] = useState(false);
  const { datos: e, recargar } = useSondeo<Estado>("/api/sistema/wan2gp", activo ? 1500 : 30_000);
  const [error, setError] = useState<string | null>(null);
  const listo = !!e && !e.falta && !e.corriendo && !e.desactualizado;
  const actualizar = !!e && !e.falta && !e.corriendo && !!e.desactualizado;
  // Al terminar una instalación lanzada aquí, Sistema vuelve a revisar (el chequeo pasa a verde).
  const avisado = useRef(false);
  useEffect(() => {
    if (!activo || !listo || avisado.current) return;
    avisado.current = true;
    alTerminar?.();
  }, [activo, listo, alTerminar]);

  async function instalar() {
    if (!confirm(t(actualizar ? "confirmarActualizar" : "confirmarInstalar"))) return;
    setError(null);
    setActivo(true);
    try {
      await postJson("/api/sistema/wan2gp", {});
      await recargar();
    } catch (x) {
      setError(x instanceof Error ? x.message : String(x));
    }
  }

  if (!e) return null;
  if (!e.disponible) return <p className="mt-2 text-xs text-tenue">{t("sinTarjeta")}</p>;
  if (listo) {
    return <p className="mt-2 text-xs text-emerald-300">{t("listo")}</p>;
  }

  const accionInstalar = function () {
    return (
      !e.corriendo && (
        <button type="button" className="boton boton-primario" onClick={() => void instalar()}>{e.error ? t("reintentar") : actualizar ? t("actualizar") : t("instalar")}</button>
      )
    );
  };

  return (
    <div className="mt-2 space-y-2">
      {actualizar ? (
        <p className="text-xs text-tenue">{t("hayNueva")}</p>
      ) : (
      <p className="text-xs text-tenue">
          {t.rich("sirve", { b: (c) => <strong>{c}</strong> })}
        </p>
      )}
      {accionInstalar()}
      {(e.corriendo || e.error) && (
        <ol className="space-y-0.5 text-xs" aria-live="polite">
          {e.pasos.map((p) => (
            <li key={p.id} className={COLOR[p.estado]}><span aria-hidden className="inline-block w-4">{MARCA[p.estado]}</span>{fr(p.nombre)}</li>
          ))}
        </ol>
      )}
      {e.corriendo && <p className="text-xs text-tenue">{t("puedesCerrar", { ultimo: e.registro.at(-1) ?? t("empezando") })}</p>}
      {e.error && <Aviso tipo="error">{t("noSePudo", { error: fr(e.error, true) })}</Aviso>}
      {error && <Aviso tipo="error">{error}</Aviso>}
      {e.registro.length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer text-tenue">{t("verRegistro")}</summary>
          <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap rounded bg-black/40 p-2 font-mono">{e.registro.slice(-80).join("\n")}</pre>
        </details>
      )}
    </div>
  );
}
