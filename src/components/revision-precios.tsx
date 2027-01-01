"use client";
/**
 * «Antes de publicar un precio», dentro de «Mi negocio»: dónde se comparan los precios y cada cuánto. Con eso
 * encendido, un anuncio que dice un precio no se publica hasta que alguien marca en la revisión que lo comparó.
 */
import { useTranslations } from "next-intl";
import { useState } from "react";
import { MAX_LUGARES_PRECIO, type RevisionPrecios as Precios } from "@/lib/memoria";
import { Aviso } from "./comun";
import { useMemoria } from "./use-memoria";

const VACIO: Precios = { revisar: false, lugares: [], dias: 7 };

export function RevisionPrecios() {
  const t = useTranslations("ajustes.revisionPrecios");
  const { datos, cambiar } = useMemoria();
  const [lugares, setLugares] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  if (!datos?.negocio) return null;
  const negocio = datos.negocio;
  const actual: Precios = { ...VACIO, ...datos.memoria.precios };
  const texto = lugares ?? actual.lugares.join("\n");

  async function guardar(cambio: Partial<Precios>) {
    setGuardando(true);
    setError(null);
    try {
      const sig = { ...actual, ...cambio };
      await cambiar(negocio.id, { accion: "precios", precios: { ...sig, lugares: sig.lugares.slice(0, MAX_LUGARES_PRECIO) } });
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return false;
    } finally {
      setGuardando(false);
    }
  }
  const deTexto = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, MAX_LUGARES_PRECIO);

  return (
    <div className="space-y-2 rounded-lg border border-borde p-3">
      <p className="etiqueta">{t("titulo")}</p>
      <p className="text-sm text-tenue">{t("intro")}</p>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={actual.revisar} disabled={guardando} onChange={(e) => void guardar({ revisar: e.target.checked })} />
        {t("revisar")}
      </label>
      {actual.revisar && (
        <>
          <label className="block text-sm">
            <span className="etiqueta">{t("lugares")}</span>
            <textarea className="campo min-h-28 w-full" value={texto} maxLength={2200} placeholder={t("ejLugares")}
              onChange={(e) => setLugares(e.target.value)}
              onBlur={() => { if (lugares !== null) void guardar({ lugares: deTexto(lugares) }).then((ok) => ok && setLugares(null)); }} />
            <span className="mt-1 block text-xs text-tenue">{t("lugaresAyuda", { n: MAX_LUGARES_PRECIO })}</span>
          </label>
          <label className="flex items-center gap-2 text-sm">
            {t("cada")}
            <input className="campo w-20" type="number" min={1} max={90} value={actual.dias} disabled={guardando}
              onChange={(e) => { const n = Math.round(Number(e.target.value)); if (n >= 1 && n <= 90) void guardar({ dias: n }); }} />
            {t("dias")}
          </label>
        </>
      )}
      {error && <Aviso tipo="error">{error}</Aviso>}
    </div>
  );
}
