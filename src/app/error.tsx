"use client";
/** Si una pantalla falla al abrirse: aviso en el idioma de la interfaz, con la barra a la vista y una salida. */
import Link from "next/link";
import { AvisarFallo } from "@/components/dialogo-opinion";
import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { olvidarTodo } from "@/lib/recuerdo";

export default function ErrorPagina({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations("errores.pagina");
  const tc = useTranslations("comun");
  const pestana = t("pestana");
  useEffect(() => {
    document.title = pestana;
    olvidarTodo();
    console.error(error);
  }, [error, pestana]);
  return (
    <section className="mx-auto max-w-md py-12 text-center" role="alert">
      <h1 className="titulo-pagina">{t("titulo")}</h1>
      <p className="mt-2 text-sm text-tenue">{t("texto")}</p>
      <div className="mt-5 flex justify-center gap-2">
        <button type="button" className="boton boton-primario" onClick={reset}>{tc("volverAIntentar")}</button>
        <Link href="/" className="boton">{tc("irAlInicio")}</Link>
      </div>
      <div className="mt-3">
        <AvisarFallo texto={`La pantalla falló al abrirse: ${error.message || "sin detalle"}${error.digest ? ` (${error.digest})` : ""}`} />
      </div>
      {error.message && (
        <details className="mt-4 text-left text-xs text-tenue">
          <summary className="cursor-pointer">{t("detalle")}</summary>
          <p className="mt-1 break-words font-mono">{error.message}{error.digest ? ` (${error.digest})` : ""}</p>
        </details>
      )}
    </section>
  );
}
