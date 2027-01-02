"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import type { Mirada } from "@/servicios/segunda-mirada";
import { postJson } from "./comun";
import { SelectorModelo } from "./selector-modelo";

/** `falta`: por qué no miró las imágenes (el modelo elegido no las recibe, o no hay un video de esta versión). */
type Respuesta = Mirada & { falta: "modelo" | "video" | null };

/** «Segunda mirada»: qué entiende alguien que no sabe nada del video. La persona compara; no hay nota. */
export function SegundaMirada({ proyectoId }: { proyectoId: string }) {
  const t = useTranslations("editor.segundaMirada");
  const [estado, setEstado] = useState<{ cargando?: boolean; mirada?: Respuesta; error?: string }>({});
  const pedir = async () => {
    setEstado({ cargando: true });
    try {
      setEstado({ mirada: await postJson<Respuesta>(`/api/proyectos/${proyectoId}/segunda-mirada`, {}) });
    } catch (e) {
      setEstado({ error: e instanceof Error ? e.message : String(e) });
    }
  };
  const m = estado.mirada;

  return (
    <details className="rounded border border-borde p-3 text-sm">
      <summary className="cursor-pointer font-medium">{t("titulo")}</summary>
      <div className="mt-2 space-y-2">
        <p className="text-tenue">
          {t("explicacion")}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="boton py-1 text-sm" disabled={estado.cargando} onClick={() => void pedir()}>
            {estado.cargando ? t("mirando") : m ? t("otraVez") : t("pedir")}
          </button>
          <SelectorModelo tarea="segunda-mirada" />
        </div>
        {estado.error && <p className="text-xs text-red-300" role="alert">{estado.error}</p>}
        {m && (
          <div className="space-y-2" role="status">
            <p className="text-xs text-tenue">{m.imagenes ? t("miro", { n: m.imagenes }) : t(`soloPalabras.${m.falta ?? "fallo"}`)}</p>
            <dl className="space-y-1">
              {([[t("trata"), m.trata], [t("paraQuien"), m.paraQuien], [t("pide"), m.pide]] as const).map(([pregunta, respuesta]) => (
                <div key={pregunta}>
                  <dt className="text-xs text-tenue">{pregunta}</dt>
                  <dd>{respuesta}</dd>
                </div>
              ))}
            </dl>
            <div>
              <p className="text-xs text-tenue">{t("noSeEntiende")}</p>
              {m.noSeEntiende.length ? (
                <ul className="list-disc pl-5">{m.noSeEntiende.map((x) => <li key={x}>{x}</li>)}</ul>
              ) : (
                <p>{t("nadaConfuso")}</p>
              )}
            </div>
            <p className="text-xs text-tenue">{t("pie")}</p>
          </div>
        )}
      </div>
    </details>
  );
}
