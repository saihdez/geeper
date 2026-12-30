"use client";
/** En Plugins: cuánto pesan las skills en cada conversación y los paquetes que se pueden dejar en reposo. */
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { IdPaquete, Reposo } from "@/servicios/shady/reposo";
import { postJson } from "./comun";
import { Interruptor } from "./media-piezas";

export function PesoSkills<D extends { reposo: Reposo }>({ reposo, alCambiar }: { reposo: Reposo; alCambiar: (d: D) => void }) {
  const t = useTranslations("shady.plugins.reposo");
  const idioma = useLocale();
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const numero = (n: number) => new Intl.NumberFormat(idioma, { maximumSignificantDigits: 2, useGrouping: "always" }).format(n);
  const despiertos = reposo.paquetes.filter((p) => !p.reposo);
  if (reposo.paquetes.length === 0) return null;
  const cambiar = (paquetes: IdPaquete[], activo: boolean) => {
    if (trabajando) return;
    setTrabajando(true); setError(null);
    postJson<D>("/api/shady/complementos/limpiar", { accion: activo ? "reposar" : "despertar", paquetes })
      .then(alCambiar, (e: unknown) => setError(e instanceof Error ? e.message : String(e)))
      .finally(() => setTrabajando(false));
  };
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-60">
          <h3 className="text-sm font-semibold">{t("titulo")} <span className="font-normal tabular-nums text-tenue">· {t("total", { n: numero(reposo.tokens) })}</span></h3>
          <p className="text-xs text-tenue">{t("intro")}</p>
        </div>
        {despiertos.length > 0 && (
          <button type="button" className="boton min-h-9 text-sm" disabled={trabajando} onClick={() => cambiar(despiertos.map((p) => p.id), true)}>
            {t("todos", { n: numero(despiertos.reduce((n, p) => n + p.tokens, 0)) })}
          </button>
        )}
      </div>
      <ul className="grid gap-x-6 border-y border-white/[.06] sm:grid-cols-2">
        {reposo.paquetes.map((p) => (
          <li key={p.id} className="flex min-h-11 items-center gap-3 py-2">
            <span className="min-w-0 flex-1">
              <span className="block text-sm">{t(`paquetes.${p.id}`)}</span>
              <span className="block text-xs tabular-nums text-tenue">{t(p.reposo ? "enReposo" : "despierto", { n: p.cuantas, tokens: numero(p.tokens) })}</span>
            </span>
            <Interruptor activo={p.reposo} etiqueta={t("etiqueta", { nombre: t(`paquetes.${p.id}`) })} cambiar={(v) => cambiar([p.id], v)} />
          </li>
        ))}
      </ul>
      {error && <p className="text-sm text-naranja" role="alert">{error}</p>}
    </section>
  );
}
