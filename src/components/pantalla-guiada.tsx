"use client";
import { useId } from "react";
import { estadoGuiado } from "@/lib/guiada";
import { Aviso } from "./comun";

/**
 * Un patrón para todas las pantallas: lo obligatorio arriba (≤ 3), el botón que dice qué falta, y «Ajustes»
 * plegado con todo lo demás ya puesto. Copiado del de Anuncios (plantillas-campana) y del de Invitaciones.
 */
export function PantallaGuiada({
  titulo, intro, obligatorio, falta, accion, onAccion, ocupado = false, error, usando, ajustes, ajustesTitulo = "Ajustes (ya vienen listos)", subtitulo = false, children,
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
  const est = estadoGuiado(falta, accion, ocupado);
  const idFalta = useId();
  return (
    <div className="space-y-5">
      <div>
        {subtitulo ? <h2 className="text-lg font-semibold">{titulo}</h2> : <h1 className="text-2xl font-bold tracking-tight">{titulo}</h1>}
        {intro && <p className="mt-1 max-w-2xl text-sm text-tenue">{intro}</p>}
        {usando && <p className="mt-1 text-sm text-tenue">{usando}</p>}
      </div>
      <div className="space-y-4">{obligatorio}</div>
      {error && <Aviso tipo="error">{error}</Aviso>}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="boton boton-primario"
          disabled={!est.listo}
          aria-describedby={est.mensaje ? idFalta : undefined}
          onClick={onAccion}
        >
          {ocupado ? "Un momento…" : est.etiqueta}
        </button>
        {est.mensaje && <p id={idFalta} className="text-sm text-amber-300" role="status">{est.mensaje}</p>}
      </div>
      {ajustes && (
        <details className="rounded-lg border border-slate-800 p-3">
          <summary className="cursor-pointer text-sm font-medium">{ajustesTitulo}</summary>
          <div className="mt-3 space-y-4">{ajustes}</div>
        </details>
      )}
      {children}
    </div>
  );
}
