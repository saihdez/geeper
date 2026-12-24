"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Dibujo, type NombreDibujo } from "./dibujo";

/**
 * Sección todavía vacía (plan de renovación, T8): qué hay aquí, UNA acción principal y «Ver un ejemplo»
 * plegado, que cuenta con palabras cómo queda algo ya hecho (sin datos inventados en la pantalla). `dibujo` sólo
 * si el objeto dice de qué va la sección.
 */
export function Vacio({ texto, accion, ejemplo, dibujo }: { texto: string; dibujo?: NombreDibujo; accion?: { texto: string } & ({ href: string } | { alPulsar: () => void }); ejemplo: string }) {
  const t = useTranslations("comun");
  return (
    <div className="tarjeta space-y-3 p-6 text-center">
      {dibujo && <Dibujo nombre={dibujo} className="mx-auto w-56 max-w-full" />}
      <p className="text-sm text-tenue">{texto}</p>
      {accion && ("href" in accion
        ? <Link href={accion.href} className="boton boton-primario">{accion.texto}</Link>
        : <button type="button" className="boton boton-primario" onClick={accion.alPulsar}>{accion.texto}</button>)}
      <details className="text-sm text-tenue">
        <summary className="cursor-pointer">{t("verEjemplo")}</summary>
        <p className="mx-auto mt-2 max-w-md">{ejemplo}</p>
      </details>
    </div>
  );
}
