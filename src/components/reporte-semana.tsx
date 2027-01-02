"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { idiomaFormato, numero } from "@/lib/formato";
import type { Reporte } from "@/lib/reporte";

type TextosReporte = ReturnType<typeof useTranslations<"reporte">>;

const dia = (iso: string) => new Date(iso).toLocaleDateString(idiomaFormato(), { day: "numeric", month: "long" });

/** Las frases del bloque de Resultados, en el idioma de la interfaz; juntas son lo que copia «Copiar resumen». */
export function frasesReporte(r: Reporte, t: TextosReporte): string[] {
  return [
    t("rango", { desde: dia(r.desde), hasta: dia(r.hasta) }),
    t("publicados", { n: r.publicados }),
    r.ganadas === null ? t("sinDato") : t("ganadas", { ganadas: numero(r.ganadas), n: r.comparados }),
    ...(r.creciente ? [t("creciente", { titulo: r.creciente.titulo, ganadas: numero(r.creciente.ganadas) })] : []),
    ...(r.repetir ? [t("repetir", { titulo: r.repetir })] : []),
  ];
}

/** «Tu semana en números», arriba en Resultados. Sin IA y sin enviar nada: sólo se puede copiar. */
export function ReporteSemana({ reporte }: { reporte: Reporte | null }) {
  const t = useTranslations("reporte");
  const [estado, setEstado] = useState<"" | "ok" | "error">("");
  const frases = reporte ? frasesReporte(reporte, t) : [];
  return (
    <section className="tarjeta space-y-2 p-4" aria-labelledby="reporte-titulo">
      <h2 id="reporte-titulo" className="font-medium">{t("titulo")}</h2>
      {!reporte ? (
        <p className="text-sm text-tenue">{t("proximoLunes")}</p>
      ) : (
        <>
          <ul className="space-y-1 text-sm">{frases.map((f) => <li key={f}>{f}</li>)}</ul>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="boton" onClick={() => void navigator.clipboard.writeText(`${t("titulo")}\n${frases.join("\n")}`).then(() => setEstado("ok"), () => setEstado("error"))}>{t("copiar")}</button>
            <span className="text-xs text-tenue" role="status">{estado === "ok" ? t("copiado") : estado === "error" ? t("noCopia") : ""}</span>
          </div>
        </>
      )}
    </section>
  );
}
