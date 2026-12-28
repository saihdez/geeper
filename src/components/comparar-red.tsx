"use client";
/** Cómo va una red frente a lo normal en ella (src/lib/estadisticas/referencia.ts). */
import { useTranslations } from "next-intl";
import { useState } from "react";
import { comparar, FUENTE_REFERENCIA } from "@/lib/estadisticas/referencia";
import { numero } from "./comun";

const CLASE = { alto: "text-emerald-300", normal: "text-texto", bajo: "text-amber-300" };

export function CompararRed({ red, nombre, videos }: { red: string; nombre: string; videos: { interaccion: number | null; publicada: string | null }[] }) {
  const t = useTranslations("resultados.comparar");
  const [ahora] = useState(() => Date.now());
  const c = comparar(red, videos, ahora);
  if (!c) return null;
  const cien = (x: number) => numero(x * 100, 1);
  // La barra llega hasta el doble de lo alto: así la marca propia casi nunca se sale.
  const pos = (x: number) => `${Math.min(100, (x / (c.alto * 2)) * 100)}%`;
  return (
    <div className="mt-2 space-y-2 rounded-lg border border-borde p-3 text-sm">
      <p><b className={CLASE[c.nivel]}>{t(`nivel.${c.nivel}`, { red: nombre })}</b> {t("frase", { tuyo: cien(c.tuyo), normal: cien(c.normal) })}</p>
      <div className="relative h-2 rounded-full bg-[rgb(var(--tinta)/.1)]" aria-hidden="true">
        <span className="absolute inset-y-0 rounded-full bg-[rgb(var(--tinta)/.25)]" style={{ left: pos(c.bajo), width: `calc(${pos(c.alto)} - ${pos(c.bajo)})` }} />
        <span className="absolute -inset-y-1 w-1 -translate-x-1/2 rounded-full bg-acento" style={{ left: pos(c.tuyo) }} />
      </div>
      <p className="text-xs text-tenue">
        {t("zona", { bajo: cien(c.bajo), alto: cien(c.alto) })} {t("ritmo", { tuyo: numero(c.tuyoPorSemana, 1), normal: numero(c.porSemana, 1) })}{" "}
        <a className="underline" href={FUENTE_REFERENCIA} target="_blank" rel="noreferrer">{t("fuente")}</a>
      </p>
    </div>
  );
}
