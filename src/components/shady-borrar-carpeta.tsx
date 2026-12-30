"use client";
/** «Borrar todas» de una carpeta de la barra de ShadyAI (un repo o un proyecto), con lo que se pierde a la vista. */
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";
import type { TareaLista } from "./shady-historial";

export interface Borrable { id: string; tipo: "charla" | "tarea"; estado?: TareaLista["estado"] }

/** Las que están trabajando se quedan; de las demás, cuántas tienen cambios que nadie integró. */
export function repartoBorrado<T extends Borrable>(lista: T[]) {
  const borrar = lista.filter((e) => e.estado !== "trabajando");
  return { borrar, trabajando: lista.length - borrar.length, sinIntegrar: borrar.filter((e) => e.tipo === "tarea" && e.estado !== "integrada" && e.estado !== "descartada").length };
}

export function BorrarCarpeta<T extends Borrable>({ carpeta, lista, borrarUna, alTerminar }: {
  carpeta: string; lista: T[]; borrarUna: (e: T) => Promise<unknown>; alTerminar: (borradas: T[]) => Promise<void>;
}) {
  const t = useTranslations("shady.historial");
  const ventana = useRef<HTMLDialogElement>(null);
  const [hechas, setHechas] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { borrar, trabajando, sinIntegrar } = repartoBorrado(lista);
  const ocupado = hechas !== null;
  if (!lista.length) return null;

  async function borrarTodas() {
    setError(null);
    const listas: T[] = [];
    const fallos: string[] = [];
    // De a una: el servicio limpia la copia de trabajo de cada tarea. Si una falla, siguen las demás.
    for (const [i, e] of borrar.entries()) {
      setHechas(i);
      try {
        await borrarUna(e);
        listas.push(e);
      } catch (x) {
        fallos.push(x instanceof Error ? x.message : String(x));
      }
    }
    await alTerminar(listas);
    setHechas(null);
    if (fallos.length) setError(t("borrarCarpetaFallo", { n: fallos.length, motivo: fallos[0]! }));
    else ventana.current?.close();
  }

  return (
    <>
      <button type="button" className="boton-redondo shrink-0 text-tenue" aria-haspopup="dialog" aria-label={t("borrarCarpeta", { carpeta })} title={t("borrarCarpeta", { carpeta })}
        onClick={() => { setError(null); ventana.current?.showModal(); }}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="size-3.5" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5" /></svg>
      </button>
      <dialog ref={ventana} aria-label={t("borrarCarpeta", { carpeta })} onCancel={(e) => { if (ocupado) e.preventDefault(); }}
        className="m-auto w-[min(26rem,92vw)] space-y-3 rounded-2xl border border-borde bg-fondo p-5 text-sm text-inherit shadow-xl backdrop:bg-black/60">
        <h2 className="text-base font-semibold wrap-break-word">{t("borrarCarpeta", { carpeta })}</h2>
        <p>{borrar.length ? t("borrarCarpetaCuantas", { n: borrar.length }) : t("borrarCarpetaNinguna")}</p>
        {sinIntegrar > 0 && <p className="font-medium text-naranja">{t("borrarCarpetaSinIntegrar", { n: sinIntegrar })}</p>}
        {trabajando > 0 && <p className="text-tenue">{t("borrarCarpetaTrabajando", { n: trabajando })}</p>}
        {ocupado && <p role="status">{t("borrarCarpetaAvance", { n: hechas + 1, total: borrar.length })}</p>}
        {error && <p role="alert" className="text-naranja">{error}</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="boton" disabled={ocupado} onClick={() => ventana.current?.close()}>{t("cancelarPublicacion")}</button>
          {borrar.length > 0 && <button type="button" className="boton boton-peligro" disabled={ocupado} onClick={() => void borrarTodas()}>{t("borrarCarpetaSi", { n: borrar.length })}</button>}
        </div>
      </dialog>
    </>
  );
}
