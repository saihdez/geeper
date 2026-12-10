"use client";
import { useModoAvanzado } from "./use-modo";

/** En Modo avanzado muestra su contenido tal cual; en simple lo guarda bajo un resumen plegado. Nada se pierde. */
export function Plegado({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  const [avanzado] = useModoAvanzado();
  if (avanzado) return <>{children}</>;
  return (
    <details className="rounded-lg border border-borde p-3">
      <summary className="cursor-pointer text-sm font-medium">{titulo}</summary>
      <div className="mt-3 space-y-4">{children}</div>
    </details>
  );
}

/** Sólo se ve en Modo avanzado. */
export function SoloAvanzado({ children }: { children: React.ReactNode }) {
  const [avanzado] = useModoAvanzado();
  return avanzado ? <>{children}</> : null;
}
