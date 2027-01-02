"use client";
/** «Lo que usaste desde Geeper»: cada modelo de un servicio con sus pedidos y tokens (panel «Cuentas»). */
import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { LugarModelo } from "@/servicios/uso-modelos";
import type { PeriodoUso, ResumenUso } from "@/servicios/uso-modelos-resumen";
import { pedir } from "./comun";

const PERIODOS: PeriodoUso[] = ["hoy", "semana", "mes"];

/** Lo pide al abrir el panel y cada medio minuto mientras se ve. */
export function useUsoModelos(activo: boolean): ResumenUso | null {
  const [uso, setUso] = useState<ResumenUso | null>(null);
  useEffect(() => {
    if (!activo) return;
    let vivo = true;
    const traer = () => { if (!document.hidden) pedir<ResumenUso>("/api/cuentas-ia/modelos").then((u) => { if (vivo) setUso(u); }, () => { /* se queda lo último que se vio */ }); };
    traer();
    const reloj = setInterval(traer, 30_000);
    return () => { vivo = false; clearInterval(reloj); };
  }, [activo]);
  return uso;
}

export function UsoModelos({ lugar, uso }: { lugar: LugarModelo; uso: ResumenUso | null }) {
  const t = useTranslations("ajustes.cuentasIa.usoModelos");
  const idioma = useLocale();
  const [periodo, elegir] = useState<PeriodoUso>("semana");
  if (!uso) return null;
  const modelos = uso[periodo][lugar];
  const corto = (n: number) => n.toLocaleString(idioma, { notation: "compact", maximumFractionDigits: 1 });
  const mayor = Math.max(1, ...modelos.map((m) => m.tokens));
  return (
    <section className="space-y-2 border-t border-[rgb(var(--tinta)/.1)] pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-xs font-medium">{t("titulo")}</h4>
        <div role="group" aria-label={t("periodo")} className="flex gap-1">
          {PERIODOS.map((p) => (
            <button key={p} type="button" aria-pressed={periodo === p} onClick={() => elegir(p)}
              className={`rounded-full px-2 py-0.5 text-[11px] ${periodo === p ? "bg-[rgb(var(--tinta)/.14)] font-medium" : "text-tenue"}`}>{t(p)}</button>
          ))}
        </div>
      </div>
      {!modelos.length && <p className="text-xs text-tenue">{t("nada")}</p>}
      <ul className="max-h-48 space-y-2 overflow-y-auto overscroll-y-contain">
        {modelos.map((m) => (
          <li key={m.nombre} className="space-y-1 text-xs">
            <div className="flex justify-between gap-2">
              <span className="min-w-0 truncate" title={m.nombre}>{m.nombre}</span>
              <span className="shrink-0 tabular-nums text-tenue">{t("pedidos", { n: m.pedidos })}{m.tokens > 0 && ` · ${t("tokens", { n: corto(m.tokens) })}`}</span>
            </div>
            {m.tokens > 0 && <div aria-hidden className="h-1 overflow-hidden rounded-full bg-[rgb(var(--tinta)/.1)]"><div className="h-full rounded-full bg-acento" style={{ width: `${Math.max(2, (m.tokens / mayor) * 100)}%` }} /></div>}
            {m.fallos > 0 && <p className="text-[11px] text-naranja">{t("fallos", { n: m.fallos })}</p>}
          </li>
        ))}
      </ul>
      <p className="text-[11px] text-tenue">{t(`nota.${lugar}`)}</p>
    </section>
  );
}
