"use client";
import { useTranslations } from "next-intl";
import { useId } from "react";
import { Aviso, LineaFalta } from "./comun";

/**
 * Un patrón para todas las pantallas: lo obligatorio arriba (≤ 3), el botón que dice qué falta, y «Ajustes»
 * plegado con todo lo demás ya puesto. Copiado del de Anuncios (plantillas-campana) y del de Invitaciones.
 */
export function PantallaGuiada({
  titulo, intro, obligatorio, falta, accion, onAccion, ocupado = false, error, usando, ajustes, ajustesTitulo, subtitulo = false, children,
}: {
  titulo: string;
  intro?: string;
  /** Lo que sólo la persona puede decidir. */
  obligatorio: React.ReactNode;
  /** Lo que falta, en palabras que caben tras «Falta: » (vacío = listo). */
  falta: string[];
  /** Lo que dice el botón cuando está listo: «Crear el video». */
  accion: string;
  onAccion: () => void;
  ocupado?: boolean;
  error?: string | null;
  /** «Salón de belleza · cambiar»: de dónde salen los valores que vienen puestos. */
  usando?: React.ReactNode;
  ajustes?: React.ReactNode;
  ajustesTitulo?: string;
  /** Dentro de otra página que ya tiene su título: el de esta pantalla pasa a ser un h2. */
  subtitulo?: boolean;
  /** Lo que va debajo (listas, vacío, ejemplos). */
  children?: React.ReactNode;
}) {
  const t = useTranslations("ajustes.pantallaGuiada");
  // Lo que dice el botón: la acción, o lo que falta si hay algo (como `estadoGuiado` de lib/guiada.ts).
  const listo = !ocupado && falta.length === 0;
  const etiqueta = !ocupado && falta.length ? t("falta", { item: falta[0]! }) : accion;
  const idFalta = useId();
  return (
    <div className="space-y-5">
      <div>
        {subtitulo ? <h2 className="text-lg font-semibold">{titulo}</h2> : <h1 className="titulo-pagina">{titulo}</h1>}
        {intro && <p className="mt-1 max-w-2xl text-sm text-tenue">{intro}</p>}
        {usando && <p className="mt-1 text-sm text-tenue">{usando}</p>}
      </div>
      <div className="space-y-4">{obligatorio}</div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="boton boton-primario"
          disabled={!listo}
          aria-describedby={!ocupado && falta.length ? idFalta : undefined}
          onClick={onAccion}
        >
          {ocupado ? t("ocupado") : etiqueta}
        </button>
        <LineaFalta id={idFalta} faltan={ocupado ? [] : falta} />
      </div>
      {ajustes && (
        <details className="rounded-lg border border-slate-800 p-3">
          <summary className="cursor-pointer text-sm font-medium">{ajustesTitulo ?? t("ajustesTitulo")}</summary>
          <div className="mt-3 space-y-4">{ajustes}</div>
        </details>
      )}
      {children}
    </div>
  );
}
