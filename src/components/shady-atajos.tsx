"use client";
/** En una tarea terminada: pruebas saltadas o borradas, errores callados y reglas apagadas (atajos.ts), antes de integrar. */
import { useTranslations } from "next-intl";
import { CLASES_ATAJO, pedidoSinAtajos, type Atajo } from "@/servicios/shady/atajos";

export function AtajosTarea({ atajos, disabled, pedir }: { atajos: Atajo[]; disabled: boolean; pedir: (que: { pedido: string; visible: string }) => void }) {
  const t = useTranslations("shady.atajos");
  if (!atajos.length) return null;
  return (
    <section className="tarjeta space-y-3 p-3 text-sm" aria-label={t("titulo")}>
      <div className="space-y-1">
        <h3 className="font-medium text-amber-300">{t("titulo")}</h3>
        <p className="text-tenue">{t("que")}</p>
      </div>
      <ul className="space-y-2">
        {CLASES_ATAJO.map((clase) => {
          const suyos = atajos.filter((a) => a.clase === clase);
          const n = clase === "prueba-borrada" ? suyos.reduce((s, a) => s + Number(a.texto), 0) : suyos.length;
          return n > 0 && <li key={clase}>{t(clase, { n })}</li>;
        })}
      </ul>
      <details className="text-xs text-tenue">
        <summary className="cursor-pointer">{t("donde")}</summary>
        <ul className="mt-1 max-h-48 space-y-1 overflow-auto">
          {atajos.map((a, i) => <li key={i} className="break-all font-mono">{a.archivo}{a.linea ? `:${a.linea}` : ""}</li>)}
        </ul>
      </details>
      <button type="button" className="boton" disabled={disabled} onClick={() => pedir({ pedido: pedidoSinAtajos(atajos), visible: t("pedido") })}>{t("arreglar")}</button>
    </section>
  );
}
