"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { postJson } from "./comun";

const POSICIONES = ["arriba", "centro", "abajo"] as const;

/** «Onda de la voz»: una línea que se mueve con lo que se dice. Para podcasts y videos de voz sola. */
export function PanelOnda({ proyectoId, posicion, ocupado, alCambiar }: { proyectoId: string; posicion: "arriba" | "centro" | "abajo" | null; ocupado: boolean; alCambiar: () => void }) {
  const t = useTranslations("paneles.onda");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function fijar(nueva: "arriba" | "centro" | "abajo" | null) {
    setEnviando(true);
    setError(null);
    try {
      await postJson(`/api/proyectos/${proyectoId}/editar`, { edicion: { tipo: "fijarOnda", posicion: nueva } });
      alCambiar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="space-y-2">
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={Boolean(posicion)} disabled={ocupado || enviando} onChange={(e) => void fijar(e.target.checked ? "centro" : null)} />
        {t("mostrar")}
      </label>
      <p className="text-xs text-tenue">{t("ayuda")}</p>
      {posicion && (
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={t("dondeVa")}>
          {POSICIONES.map((x) => (
            <button key={x} type="button" role="radio" aria-checked={posicion === x} disabled={ocupado || enviando} onClick={() => void fijar(x)}
              className={`rounded-full border px-3 py-1 text-sm ${posicion === x ? "border-sky-500 bg-sky-950/40" : "border-borde hover:bg-white/5"}`}>
              {t(`posicion.${x}`)}
            </button>
          ))}
        </div>
      )}
      {error && <p className="text-xs text-amber-200">{error}</p>}
    </div>
  );
}
