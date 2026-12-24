"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import type { OpcionModelo, TareaIa } from "@/lib/modelos-ia-tareas";

type Estado = { opciones: OpcionModelo[]; elegido: string; fija: boolean };

/** Las opciones en bloques seguidos del mismo grupo, en el orden en que llegan (las sin grupo, sueltas). */
export function gruposDe(opciones: readonly OpcionModelo[]): [string, OpcionModelo[]][] {
  const r: [string, OpcionModelo[]][] = [];
  for (const o of opciones) {
    const g = o.grupo ?? "";
    const ultimo = r.at(-1);
    if (ultimo && ultimo[0] === g) ultimo[1].push(o);
    else r.push([g, [o]]);
  }
  return r;
}

/** Con qué modelo de IA se va a generar, y cambiarlo. La elección queda guardada para esa sección. */
export function SelectorModelo({ tarea, className = "", etiqueta: propia, pastilla }: { tarea: TareaIa; className?: string; etiqueta?: string; /** Para la barra de escribir: sólo la pastilla, sin el rótulo a la vista. */ pastilla?: boolean }) {
  const t = useTranslations("modeloIa");
  const etiqueta = propia ?? t("etiqueta");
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
      setError(t("noGuardo"));
    }
  };

  return (
    <label className={`flex flex-wrap items-center gap-2 text-xs ${className}`}>
      <span className={pastilla ? "sr-only" : "opacity-70"}>{etiqueta}</span>
      <select className={pastilla ? "pastilla" : "campo w-auto max-w-full"} value={estado.elegido} onChange={(e) => void cambiar(e.target.value)}>
        {gruposDe(estado.opciones).map(([grupo, opciones]) => {
          const lista = opciones.map((o) => (
            <option key={o.id} value={o.id}>
              {o.nombre}
            </option>
          ));
          return grupo ? <optgroup key={grupo} label={grupo}>{lista}</optgroup> : lista;
        })}
      </select>
      {error && <span role="alert">{error}</span>}
    </label>
  );
}
