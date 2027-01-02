"use client";
/** «Mis ideas»: temas anotados para después, del negocio en uso. En la web no aparece (viven en la PC). */
import { useTranslations } from "next-intl";
import { useState } from "react";
import { llano, type Idea } from "@/lib/memoria";
import { useMemoria } from "./use-memoria";

type Origen = Idea["origen"];

export function GuardarIdea({ texto, origen, etiqueta: propia }: { texto: string; origen: Origen; etiqueta?: string }) {
  const t = useTranslations("compartido");
  const etiqueta = propia ?? t("guardarDespues");
  const { datos, cambiar } = useMemoria();
  const [error, setError] = useState<string | null>(null);
  const negocio = datos?.negocio;
  const frase = texto.trim().slice(0, 200);
  if (!negocio || !frase) return null;
  const guardada = datos.memoria.ideas?.some((i) => i.estado === "por_hacer" && llano(i.texto) === llano(frase));
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <button type="button" className="text-xs text-cyan-300 underline disabled:text-tenue disabled:no-underline" disabled={guardada}
        aria-label={t("guardarAria", { etiqueta, texto: frase })}
        onClick={() => void cambiar(negocio.id, { accion: "idea", texto: frase, origen }).then(() => setError(null), (e: unknown) => setError(e instanceof Error ? e.message : String(e)))}>
        {guardada ? t("guardadaEnIdeas") : etiqueta}
      </button>
      {error && <span className="text-xs text-red-300" role="alert">{error}</span>}
    </span>
  );
}

/** La lista plegada junto al tema. «Usar» sólo llena el campo: pasa a «hecha» cuando el video se crea. */
export function MisIdeas({ alUsar }: { alUsar: (texto: string) => void }) {
  const t = useTranslations("compartido");
  const { datos, cambiar } = useMemoria();
  const negocio = datos?.negocio;
  const pendientes = (datos?.memoria.ideas ?? []).filter((i) => i.estado === "por_hacer");
  if (!negocio || !pendientes.length) return null;
  return (
    <details className="mt-1 text-sm">
      <summary className="cursor-pointer text-xs text-cyan-300">{t("misIdeas", { n: pendientes.length })}</summary>
      <ul className="mt-2 space-y-1">
        {pendientes.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-borde px-3 py-2">
            <span className="min-w-0 flex-1 basis-48 break-words">{i.texto}</span>
            <button type="button" className="boton py-0.5 text-xs" aria-label={t("usarAria", { texto: i.texto })} onClick={() => alUsar(i.texto)}>{t("usar")}</button>
            <button type="button" className="boton py-0.5 text-xs" aria-label={t("descartarAria", { texto: i.texto })} onClick={() => void cambiar(negocio.id, { accion: "estadoIdea", id: i.id, estado: "descartada" }).catch(() => {})}>{t("descartar")}</button>
          </li>
        ))}
      </ul>
    </details>
  );
}
