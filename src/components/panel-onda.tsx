"use client";
import { useState } from "react";
import { postJson } from "./comun";

const POSICIONES = [
  { id: "arriba", nombre: "Arriba" },
  { id: "centro", nombre: "Al centro" },
  { id: "abajo", nombre: "Abajo" },
] as const;

/** «Onda de la voz»: una línea que se mueve con lo que se dice. Para podcasts y videos de voz sola. */
export function PanelOnda({ proyectoId, posicion, ocupado, alCambiar }: { proyectoId: string; posicion: "arriba" | "centro" | "abajo" | null; ocupado: boolean; alCambiar: () => void }) {
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function fijar(nueva: "arriba" | "centro" | "abajo" | null) {
    setEnviando(true);
    setError(null);
    try {
      await postJson(`/api/proyectos/${proyectoId}/editar`, { edicion: { tipo: "fijarOnda", posicion: nueva } });
      alCambiar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="space-y-2">
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={Boolean(posicion)} disabled={ocupado || enviando} onChange={(e) => void fijar(e.target.checked ? "centro" : null)} />
        Mostrar la onda de la voz
      </label>
      <p className="text-xs text-tenue">Una línea que sube y baja con lo que se dice. Para podcasts o videos donde sólo se habla.</p>
      {posicion && (
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Dónde va la onda">
          {POSICIONES.map((x) => (
            <button key={x.id} type="button" role="radio" aria-checked={posicion === x.id} disabled={ocupado || enviando} onClick={() => void fijar(x.id)}
              className={`rounded-full border px-3 py-1 text-sm ${posicion === x.id ? "border-sky-500 bg-sky-950/40" : "border-borde hover:bg-white/5"}`}>
              {x.nombre}
            </button>
          ))}
        </div>
      )}
      {error && <p className="text-xs text-amber-200">{error}</p>}
    </div>
  );
}
