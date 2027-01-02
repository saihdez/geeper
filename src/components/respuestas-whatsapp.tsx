"use client";
/** «Respuestas listas para WhatsApp»: con lo guardado del negocio, para pegarlas en la app gratis WhatsApp Business. */
import { useTranslations } from "next-intl";
import type { MarketingNegocio } from "@/lib/marketing/esquema";
import { respuestasWhatsapp } from "@/lib/marketing/respuestas-whatsapp";
import type { Negocio } from "@/lib/negocios";
import { Copiar } from "./mensajes-clientes";
import { Plegable } from "./plegable";

export function RespuestasWhatsapp({ negocio, m }: { negocio: Negocio; m: MarketingNegocio }) {
  const t = useTranslations("ajustes.respuestasWhatsapp");
  return (
    <Plegable titulo={t("titulo")} detalle={t("detalle")}>
      <ol className="list-decimal space-y-1 pl-5 text-sm text-tenue">
        {(["abre", "agrega", "usa"] as const).map((p) => <li key={p}>{t(`pasos.${p}`)}</li>)}
      </ol>
      <ul className="mt-3 divide-y divide-borde">
        {respuestasWhatsapp(negocio, m).map((r) => {
          const nombre = t(`tipos.${r.tipo}`, { de: r.de ?? "" });
          return (
            <li key={r.atajo} className="flex items-start justify-between gap-3 py-3 text-sm">
              <div className="min-w-0 space-y-1">
                <p className="font-medium break-words">{nombre} <span className="font-normal text-tenue">{r.atajo}</span></p>
                <p className="whitespace-pre-wrap break-words">{r.texto}</p>
              </div>
              <Copiar texto={r.texto} que={nombre} />
            </li>
          );
        })}
      </ul>
    </Plegable>
  );
}
