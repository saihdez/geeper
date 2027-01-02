"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { textoCreditos, type DatosCreditos } from "@/lib/creditos-texto";
import { Aviso, useSondeo } from "./comun";

/**
 * ¿Hay que dar crédito al publicar? Lo dice en una frase y, si hace falta, da el texto listo para copiar.
 * Sirve también si el video se descarga y se sube a mano.
 */
export function PanelCreditos({ proyectoId }: { proyectoId: string }) {
  const t = useTranslations("paneles.creditos");
  const { datos } = useSondeo<DatosCreditos>(`/api/proyectos/${proyectoId}/creditos`, 60_000);
  const [copiado, setCopiado] = useState<string | null>(null);
  if (!datos?.listo) return null;
  const texto = textoCreditos(datos);

  async function copiar(valor: string) {
    try {
      await navigator.clipboard.writeText(valor);
      setCopiado(valor);
    } catch {
      setCopiado(null);
    }
  }

  return (
    <section className="tarjeta space-y-2 p-4" aria-labelledby="titulo-creditos">
      <h2 id="titulo-creditos" className="font-medium">{t("titulo")}</h2>
      {texto ? (
        <>
          <p className="text-sm">{t("hacenFalta")}{" "}
            <span className="text-tenue">{t("siPublicas")}</span></p>
          <pre className="whitespace-pre-wrap rounded-lg border border-borde p-2 text-sm">{texto}</pre>
          <button type="button" className="boton" onClick={() => void copiar(texto)}>{copiado === texto ? t("copiado") : t("copiar")}</button>
        </>
      ) : (
        <p className="text-sm">{t("noHacenFalta")}</p>
      )}
      {datos.cortesia && !texto && (
        <p className="text-xs text-tenue">{t("agradecer", { texto: datos.cortesia })}{" "}
          <button type="button" className="underline" onClick={() => void copiar(datos.cortesia!)}>{copiado === datos.cortesia ? t("copiadoMin") : t("copiarMin")}</button></p>
      )}
      {(datos.avisos ?? []).map((a) => <Aviso key={a} tipo="alerta">{a}</Aviso>)}
    </section>
  );
}
