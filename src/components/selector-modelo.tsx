"use client";

import { useEffect, useState } from "react";
import type { OpcionModelo, TareaIa } from "@/lib/modelos-ia-tareas";

type Estado = { opciones: OpcionModelo[]; elegido: string; fija: boolean };

/** Con qué modelo de IA se va a generar, y cambiarlo. La elección queda guardada para esa sección. */
export function SelectorModelo({ tarea, className = "", etiqueta = "Modelo de IA" }: { tarea: TareaIa; className?: string; etiqueta?: string }) {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let vivo = true;
    fetch(`/api/modelos-ia?tarea=${tarea}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Estado | null) => vivo && d && setEstado(d))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [tarea]);

  if (!estado) return null;
  if (estado.fija) return <p className={`text-xs opacity-70 ${className}`}>{etiqueta}: {estado.opciones[0]?.nombre}</p>;

  const cambiar = async (modelo: string) => {
    const antes = estado.elegido;
    setEstado({ ...estado, elegido: modelo });
    setError("");
    const r = await fetch("/api/modelos-ia", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tarea, modelo }),
    }).catch(() => null);
    if (!r?.ok) {
      setEstado({ ...estado, elegido: antes });
      setError("No se pudo guardar el modelo.");
    }
  };

  return (
    <label className={`flex flex-wrap items-center gap-2 text-xs ${className}`}>
      <span className="opacity-70">{etiqueta}</span>
      <select className="campo w-auto max-w-full" value={estado.elegido} onChange={(e) => void cambiar(e.target.value)}>
        {estado.opciones.map((o) => (
          <option key={o.id} value={o.id}>
            {o.nombre}
          </option>
        ))}
      </select>
      {error && <span role="alert">{error}</span>}
    </label>
  );
}
