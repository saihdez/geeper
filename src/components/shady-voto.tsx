"use client";
/** Lo medido de cada modelo junto a su nombre y el 👍/👎 debajo de cada respuesta de ShadyAI. */
import { useState } from "react";
import { useTranslations } from "next-intl";
import type { ResumenModelo } from "@/servicios/shady/rendimiento";

/** «… · responde en ~4 s · 👍 90 %»: lo que se ha medido de un modelo (desde 3 respuestas). */
export function conRendimiento<T extends { detalle?: string }>(o: T, r: ResumenModelo | undefined, t: (k: "segundos" | "aprobacion" | "falla", v: Record<string, number>) => string): T {
  if (!r || r.n < 3) return o;
  const partes = [
    r.segundos !== null ? t("segundos", { s: r.segundos < 10 ? Math.round(r.segundos * 10) / 10 : Math.round(r.segundos) }) : null,
    r.aprobacion !== null ? t("aprobacion", { p: Math.round(r.aprobacion * 100) }) : null,
    r.fiable < 0.9 ? t("falla", { p: Math.round((1 - r.fiable) * 100) }) : null,
  ].filter(Boolean);
  return partes.length ? { ...o, detalle: [o.detalle, ...partes].filter(Boolean).join(" · ") } : o;
}

/** 👍/👎 debajo de una respuesta: el Automático aprende de esto. Tocar el mismo otra vez lo quita. */
export function Votar({ voto, cambiar }: { voto?: 1 | -1; cambiar: (v: 1 | -1 | undefined) => Promise<void> }) {
  const t = useTranslations("shady.voto");
  const [ocupado, setOcupado] = useState(false);
  const boton = (v: 1 | -1, etiqueta: string, d: string) => (
    <button type="button" aria-label={etiqueta} title={etiqueta} aria-pressed={voto === v} disabled={ocupado}
      className={`grid size-7 place-items-center rounded-md transition-colors hover:bg-[rgb(var(--tinta)/.08)] ${voto === v ? "text-[var(--color-acento)]" : "text-tenue"}`}
      onClick={async () => { setOcupado(true); try { await cambiar(voto === v ? undefined : v); } catch { /* sin conexión: queda como estaba */ } finally { setOcupado(false); } }}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill={voto === v ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
    </button>
  );
  return (
    <div className="mt-1 flex items-center gap-0.5">
      {boton(1, t("bien"), "M7 10v11H3V10h4Zm0 0 4-8a3 3 0 0 1 3 3v4h6a2 2 0 0 1 2 2.3l-1.4 7A2 2 0 0 1 18.6 21H7")}
      {boton(-1, t("mal"), "M17 14V3h4v11h-4Zm0 0-4 8a3 3 0 0 1-3-3v-4H4a2 2 0 0 1-2-2.3l1.4-7A2 2 0 0 1 5.4 3H17")}
    </div>
  );
}
