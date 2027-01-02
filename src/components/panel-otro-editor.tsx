"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { QUE_NO_LLEGA_FILMCRAFT } from "@/lib/que-no-llega";
import { ruta } from "@/lib/web";

/** «Editar a mano en FilmCraft»: abre el proyecto en FilmCraft (la de Media), ya cargado. */
export function PanelOtroEditor({ proyectoId, version }: { proyectoId: string; version: number }) {
  const t = useTranslations("editor.panelOtroEditor");
  return (
    <section className="tarjeta space-y-3 p-4" aria-labelledby="otro-editor">
      <h2 id="otro-editor" className="font-medium">{t("titulo")}</h2>
      <p className="text-sm">{t.rich("intro", { b: (c) => <strong>{c}</strong> })}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Link className="boton boton-primario" href={`/proyectos/${proyectoId}/filmcraft`}>{t("abrir")}</Link>
        <span className="text-xs text-tenue">{t("usaVersion", { version })}</span>
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-tenue hover:text-inherit">{t("noLlega")}</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {QUE_NO_LLEGA_FILMCRAFT.map((x, i) => <li key={x}>{t(`noLlegaLista.i${i as 0 | 1 | 2 | 3 | 4}`)}</li>)}
        </ul>
      </details>
      <p className="text-xs text-tenue">
        {t.rich("pie", { enlace: (c) => <a className="underline" href={ruta(`/api/proyectos/${proyectoId}/editor`)} download>{c}</a> })}{" "}
        {t("paqueteTrae")}{" "}
        <a className="underline" href={ruta(`/api/proyectos/${proyectoId}/otio`)} download>{t("otio")}</a>
      </p>
    </section>
  );
}
