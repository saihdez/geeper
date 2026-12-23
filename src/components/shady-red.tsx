"use client";
import { useTranslations } from "next-intl";
import { viajaPorRed } from "@/servicios/shady/charla";

/** La etiqueta debajo del modelo: si lo que escribes se queda en esta PC o viaja por internet. */
export function EtiquetaRed({ motor, conectados }: { motor: string; conectados: Parameters<typeof viajaPorRed>[1] }) {
  const t = useTranslations("shady.red");
  const red = viajaPorRed(motor, conectados);
  return (
    <span className={`text-[11px] leading-none ${red ? "text-tenue" : "text-emerald-400"}`} title={t(red ? "internetTitulo" : "localTitulo")}>
      {t(red ? "internet" : "local")}
    </span>
  );
}
