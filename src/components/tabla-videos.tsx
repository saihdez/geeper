"use client";
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Aviso } from "./comun";
import { EJEMPLO_CSV, leerTabla, MAX_FILAS, type AvisoTabla, type Lectura } from "@/lib/tabla-videos";

/**
 * Varios videos desde una tabla: se pega desde Excel o Google Sheets, o se sube un .csv. Muestra qué
 * entendió (una fila por video) antes de crear nada.
 */
export function TablaVideos({ texto, alCambiar }: { texto: string; alCambiar: (texto: string) => void }) {
  const t = useTranslations("tablaVideos");
  const [error, setError] = useState<string>();
  const archivo = useRef<HTMLInputElement>(null);
  const textoAviso = (a: AvisoTabla) => {
    const { clave, ...datos } = a;
    return t(`avisos.${clave}`, datos);
  };
  const lectura: Lectura | null = texto.trim() ? leerTabla(texto) : null;

  async function subir(f: File | undefined) {
    if (!f) return;
    if (archivo.current) archivo.current.value = "";
    if (/\.xlsx?$/i.test(f.name)) return setError(t("excel"));
    setError(undefined);
    try {
      alCambiar(await f.text());
    } catch {
      setError(t("falloLectura"));
    }
  }

  const ejemplo = `data:text/csv;charset=utf-8,${encodeURIComponent(`﻿${EJEMPLO_CSV}`)}`;
  return (
    <div className="space-y-2">
      <p className="text-sm text-tenue">
        {t.rich("explica", { max: MAX_FILAS, b: (c) => <strong>{c}</strong> })}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <a className="boton" href={ejemplo} download="videos-ejemplo.csv">{t("ejemplo")}</a>
        <button type="button" className="boton" onClick={() => archivo.current?.click()}>{t("subir")}</button>
        <input ref={archivo} type="file" accept=".csv,.tsv,.txt,text/csv,.xlsx,.xls" className="sr-only" aria-label={t("subirAria")} onChange={(e) => void subir(e.target.files?.[0])} />
        {texto && <button type="button" className="boton" onClick={() => alCambiar("")}>{t("quitar")}</button>}
      </div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <label className="block">
        <span className="text-xs text-tenue">{t("pegar")}</span>
        <textarea className="campo min-h-24 font-mono text-xs" value={texto} onChange={(e) => { setError(undefined); alCambiar(e.target.value); }} placeholder={t("placeholder")} aria-label={t("aria")} />
      </label>
      {lectura && (
        <>
          {lectura.filas.length > 0 && (
            <div className="overflow-x-auto">
              <p className="text-sm font-medium">{t("seCrean", { n: lectura.filas.length })}</p>
              <table className="mt-1 w-full text-left text-xs">
                <thead className="text-tenue"><tr><th className="pr-2">#</th><th className="pr-2">{t("tema")}</th><th className="pr-2">{t("tituloCol")}</th><th className="pr-2">{t("guion")}</th><th>{t("final")}</th></tr></thead>
                <tbody>
                  {lectura.filas.slice(0, 8).map((f, i) => (
                    <tr key={i} className="border-t border-borde align-top">
                      <td className="pr-2">{i + 1}</td>
                      <td className="max-w-48 truncate pr-2">{f.tema}</td>
                      <td className="max-w-40 truncate pr-2">{f.titulo ?? <span className="text-tenue">{t("elTema")}</span>}</td>
                      <td className="max-w-40 truncate pr-2">{f.guion ? `${f.guion.slice(0, 50)}${f.guion.length > 50 ? "…" : ""}` : <span className="text-tenue">{t("seEscribeSolo")}</span>}</td>
                      <td className="max-w-32 truncate">{f.cta ?? <span className="text-tenue">{t("laDelEstilo")}</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {lectura.filas.length > 8 && <p className="text-xs text-tenue">{t("yMas", { n: lectura.filas.length - 8 })}</p>}
            </div>
          )}
          {lectura.filas.length === 0 && <Aviso tipo="alerta">{t("sinTemas")}</Aviso>}
          {lectura.avisos.map((a) => <Aviso key={JSON.stringify(a)} tipo="alerta">{textoAviso(a)}</Aviso>)}
        </>
      )}
    </div>
  );
}
